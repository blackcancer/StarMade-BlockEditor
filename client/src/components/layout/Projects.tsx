/** @fileoverview Named local XML snapshots, package review and revision-checked merges. */
import {useState} from 'react';
import {useT} from '../../i18n/index.js';
import {useBlockStore} from '../../store/blockStore.js';
import {useConfigStore} from '../../store/configStore.js';
import {download} from '../editor/BatchDownload.js';
import {archive,requestProject,unpack,type Metadata,type Snapshot} from './projectArchive.js';

type Saved={meta:Metadata;xml:string};
type Row={id:number;name:string;target:number|null;conflict:boolean};
type Props={reload:()=>void;switchTo:(path:string)=>void};
const empty={name:'',version:'1.0.0',author:'',requires:''};

function library(key:string):Saved[]{
  try {
    const list=JSON.parse(localStorage.getItem(key)??'[]');
    return list.filter((item:Saved)=>typeof item.xml==='string' && typeof item.meta.name==='string');
  } catch {return [];}
}

/** Imported XML stays detached from the installation until the player reviews a merge plan. */
export function Projects({reload,switchTo}:Props){
  const t=useT(), p=t.project, w=t.workbench;
  const {catalogRevision,isDirty,saving}=useBlockStore();
  const directory=useConfigStore(s=>s.starmadeDir);
  const key='be.projects.'+directory;
  const [path,setPath]=useState(directory);
  const [meta,setMeta]=useState<Metadata>(empty);
  const [saved,setSaved]=useState(()=>library(key));
  const [source,setSource]=useState<ReturnType<typeof unpack>>();
  const [mode,setMode]=useState('keep');
  const [plan,setPlan]=useState<{rows:Row[];revision:string}>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const [done,setDone]=useState(false);
  const blocked=isDirty||saving||busy;
  const missing=meta.requires.split(',').map(s=>s.trim()).filter(s=>s && !saved.some(item=>item.meta.name===s));
  async function run(task:()=>Promise<void>){
    setBusy(true);setError(false);setDone(false);
    try { await task(); setDone(true); } catch { setError(true); }
    finally {setBusy(false);}
  }
  async function snapshot(zip:boolean){
    const data:Snapshot=await (await requestProject()).json();
    if(data.revision!==catalogRevision) throw Error();
    if(zip){
      const bytes=await archive(meta,data);
      download(new Blob([bytes],{type:'application/zip'}),meta.name+'.zip');
    }else{
      const next=[{meta,xml:data.xml},...saved];
      localStorage.setItem(key,JSON.stringify(next));
      setSaved(next);
    }
  }
  function load(data:ReturnType<typeof unpack>){
    setMeta(data.meta??empty); setSource(data);setPlan(undefined); setMode('keep');
  }
  async function merge(apply:boolean){
    const response=await requestProject('/api/blocks/project',{method:'POST',
      headers:{'If-Match':catalogRevision!,'Content-Type':'application/json'},
      body:JSON.stringify({xml:source!.xml,mode,apply})});
    if(apply){setPlan(undefined);reload();}
    else setPlan({rows:(await response.json()).rows,revision:catalogRevision!});
  }
  async function image(name:string){
    const kind=name.includes('_NRM')?'normal':'diffuse';
    await requestProject('/api/textures/custom-atlas?size='+name.split('/')[0]+'&map='+kind,
      {method:'PUT',body:new Blob([new Uint8Array(source!.images[name])],{type:'image/png'})});
    window.dispatchEvent(new Event('atlas-imported'));
  }
  return <section className="projects">
    <fieldset disabled={busy}>
      <legend>{p.title}</legend>
      <label>{p.profile}<input value={path} onChange={e=>setPath(e.target.value)}/></label>
      <button disabled={blocked||!path.trim()||path===directory} onClick={()=>switchTo(path.trim())}>{p.profile} →</button>
      {(['name','author','version','requires'] as const).map(field=><label key={field}>
        {field==='name'?t.field.name.label:p[field]}
        <input id={"project-"+field} value={meta[field]} onChange={e=>setMeta({...meta,[field]:e.target.value})}/>
      </label>)}
      <button disabled={blocked||!meta.name.trim()} onClick={()=>void run(()=>snapshot(false))}>{p.save}</button>
      <button disabled={blocked||!meta.name.trim()} onClick={()=>void run(()=>snapshot(true))}>{p.export}</button>
      <div className="project-snapshots">
        {saved.map((item,i)=><div key={i}>
          <button onClick={()=>load({...item,images:{}})}>{item.meta.name} · {item.meta.version}</button>
          <button title={p.export} onClick={()=>void run(async()=>{
            const bytes=await archive(item.meta,{xml:item.xml,atlases:[]});
            download(new Blob([bytes],{type:'application/zip'}),item.meta.name+'.zip');
          })}>XML ↓</button>
        </div>)}
      </div>
      {missing.length>0 && <p className="project-warning"><img alt="" src="/tools/warning.svg"/> {missing.join(', ')}</p>}
    </fieldset>
    <fieldset disabled={busy}>
      <legend>{p.migration}</legend>
      <label>{p.import}<input id="project-import" type="file" accept=".xml,.zip" onChange={e=>{
        const file=e.target.files![0];e.target.value='';
        if(file) {
          setSource(undefined);
          void run(async()=>{
            if(file.size>128*1024*1024) throw Error();
            load(unpack(new Uint8Array(await file.arrayBuffer())));
          });
        }
      }}/></label>
      {source && <>
        <p>{p.warning}</p>
        <select aria-label={p.migration} value={mode} onChange={e=>{setMode(e.target.value);setPlan(undefined)}}>
          {(['keep','copy','replace'] as const).map(k=><option key={k} value={k}>{p[k]}</option>)}
        </select>
        <button disabled={blocked} onClick={()=>void run(()=>merge(false))}>{p.check}</button>
        {plan && <div>
          <div className="merge-rows">{plan.rows.map(row=><p key={row.id} className={row.conflict?'project-warning':''}>
            {row.id} → {row.target??'—'} · {row.name}
          </p>)}</div>
          <button disabled={blocked||catalogRevision!==plan.revision} onClick={()=>{
            if(window.confirm(w.confirm)) void run(()=>merge(true));
          }}>{w.apply}</button>
        </div>}
        {Object.keys(source.images).length>0 && <strong>{p.images}</strong>}
        {Object.keys(source.images).map(name=><button key={name} disabled={blocked} onClick={()=>{
          if(window.confirm(p.write)) void run(()=>image(name));
        }}>{name}</button>)}
      </>}
    </fieldset>
    {error && <p role="alert">{w.failed}</p>}
    {done && <output>✓</output>}
  </section>;
}
