/** @fileoverview Catalogue diagnostics, comparisons, CSV and atomic numeric edits. */
import {createPortal} from 'react-dom';
import {Projects} from './Projects.js';
import {useConfig} from '../../hooks/useApi.js';
import {useMemo,useState} from 'react';
import {useT} from '../../i18n/index.js';
import {useBlockStore,type BlockDef} from '../../store/blockStore.js';
import {useModal} from '../../hooks/useModal.js';
import {download} from '../editor/BatchDownload.js';

const fields = ['hp','mass','volume','price','armor'] as const;
type Field = typeof fields[number];
type Props = {reload:()=>void};
const columns = ['id','name','xmlTypeName','icon',...fields,'blockStyle','isCustom'] as const;

/** Quote strings and neutralize spreadsheet formulas, including leading control characters. */
export function csv(rows:BlockDef[]) {
  return [columns.join(','),...rows.map(row=>columns.map(key=>{
    const value=String(row[key]);
    const safe=/^[\s=+@-]/.test(value) ? "'"+value : value;
    return '"'+safe.replaceAll('"','""')+'"';
  }).join(','))].join('\r\n');
}

/** Mount a fresh selection for each workshop session. */
export function Workshop({reload}:Props) {
  const [open,setOpen]=useState(false);
  const t=useT();
  return <>
    <button aria-label={t.workbench.title} className="btn-secondary workshop-open" onClick={()=>setOpen(true)}><img alt="" src="/tools/workshop.svg"/><span>{t.workbench.title}</span></button>
    {open && createPortal(<Session reload={reload} close={()=>setOpen(false)}/>,document.body)}
  </>;
}

/** Workshop section to open directly from a ribbon command. */
export type Section = 'diagnostics'|'bulk'|'compare'|'project'|'references';

/** Use the same dialog from the header and from individual ribbon shortcuts. */
export function Session({reload,close,initial='diagnostics'}:Props & {close:()=>void;initial?:Section}){
  const dialog=useModal();
  const {saveConfig}=useConfig(false);
  const t=useT();
  const w=t.workbench;
  const {blocks,catalogRevision,isDirty,saving}=useBlockStore();
  const [query,search]=useState('');
  const [mode,setMode]=useState<Section>(initial==='references'?'diagnostics':initial);
  const [ids,setIds]=useState<number[]>(()=>initial==='references'
    ? blocks.filter(b=>b.slabIds.length || b.styleIds.length || b.computerReference).map(b=>b.id) : []);
  const [field,setField]=useState<Field>('hp');
  const [value,setValue]=useState('');
  const [op,setOp]=useState('=');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const selected=new Set(ids);
  const [history,setHistory]=useState<{revision:typeof catalogRevision;names:Record<number,string>}>();
  const [lookupFailed,setLookupFailed]=useState(false);
  const retired=history && history.revision===catalogRevision ? history.names : null;
  async function lookup(){
    setBusy(true);setLookupFailed(false);
    try {
      const result=await fetch('/api/blocks/retired');
      if(!result.ok || result.headers.get('etag')!==catalogRevision) throw Error();
      setHistory({revision:catalogRevision,names:await result.json()});
    } catch {setLookupFailed(true);}
    finally {setBusy(false);}
  }
  const visible=blocks.filter(b=>(b.id+' '+b.name+' '+b.xmlTypeName).toLowerCase().includes(query.toLowerCase()));
  const rows=blocks.filter(b=>selected.has(b.id));
  const pair=rows.slice(0,2);
  const {issues,hasMissing}=useMemo(()=>{
    const known=new Set(blocks.map(b=>b.id));
    let hasMissing=false;
    const issues=blocks.flatMap(b=>{
      const missing=[...b.slabIds,...b.styleIds,b.computerReference].filter(id=>id>0 && !known.has(id));
      const invalid=b.textureId.filter(id=>id<0 || id>=1024 && id<1792 || id>2047);
      const list=[];
      if (missing.length) {
        hasMissing=true;
        const labels=missing.map(id=>retired?.[id] ? id+' ('+w.retired+' · '+retired[id]+')' : id);
        list.push(b.id+' · '+w.missing+' · '+labels.join(', '));
      }
      if (invalid.length) list.push(b.id+' · '+w.invalid+' · '+invalid.join(', '));
      return list;
    });
    return {issues,hasMissing};
  },[blocks,retired,w]);
  const updates=rows.map(b=>{
    const next=op==='=' ? Number(value) : b[field]*(1+Number(value)/100);
    return {id:b.id,[field]:field==='price'||field==='hp' ? Math.round(next) : next};
  });
  async function apply(){
    if(!window.confirm(w.confirm)) return;
    setBusy(true);
    try {
      const result=await fetch('/api/blocks/batch',{method:'POST',
        headers:{'If-Match':catalogRevision!,'Content-Type':'application/json'},body:JSON.stringify(updates)});
      if(!result.ok) throw Error();
      reload();close();
    } catch {setError(true);setBusy(false);}
  }
  return <dialog className="workshop" ref={dialog} onCancel={close} aria-label={w.title}>
    <div className="workshop-bar">
      <strong>{w.title} · {rows.length}</strong>
      <button onClick={close}>{t.iconPicker.closeLabel}</button>
    </div>
    <div className="workshop-bar">
      {(['project','diagnostics','compare','bulk'] as const).map(key=>
        <button key={key} aria-pressed={mode===key} onClick={()=>setMode(key)}><img alt="" src={"/tools/"+key+".svg"}/>{key==='project'?t.project.title:w[key]}</button>)}
      <button onClick={()=>download(new Blob([csv(rows.length?rows:blocks)],{type:'text/csv;charset=utf-8'}),'blocks.csv')}><img alt="" src="/tools/export.svg"/>{w.export}</button>
    </div>
    {mode==='project' ? <Projects reload={reload} switchTo={path=>{
      void saveConfig({starmadeDir:path});close();
    }}/> : <div className="workshop-columns">
      <div>
        <input placeholder={w.search} value={query} onChange={e=>search(e.target.value)}/>
        <button onClick={()=>setIds(visible.map(b=>b.id))}>{w.all}</button>
        <div className="workshop-list">
          {visible.map(b=><label key={b.id}>
            <input type="checkbox" checked={selected.has(b.id)} onChange={e=>
              setIds(e.target.checked?[...ids,b.id]:ids.filter(id=>id!==b.id))}/>
            {b.id} · {b.name}
          </label>)}
        </div>
      </div>
      <div className="workshop-list">
        {mode==='diagnostics' && <>
          <strong>{w.diagnostics} · {issues.length}</strong>
          {hasMissing && (retired ? <p>{w.retired} · {Object.keys(retired).length}</p>
            : <button disabled={busy} onClick={lookup}>{w.history}</button>)}
          {lookupFailed && <p role="alert">{w.failed}</p>}
          {issues.map(text=><p key={text}>{text}</p>)}
          {rows.map(b=><p key={b.id}>{b.id} · {w.dependencies} → {[...b.slabIds,...b.styleIds,b.computerReference].filter(Boolean).join(', ')}</p>)}
        </>}
        {mode==='compare' && <>
          <strong>{w.compare} · {pair.length}/2</strong>
          {pair.length===2 && <table><tbody>{Object.keys(pair[0]).map(k=>{
            const values=pair.map(b=>JSON.stringify(b[k as keyof BlockDef]));
            return values[0]!==values[1] && <tr key={k}><th>{k}</th><td>{values[0]}</td><td>{values[1]}</td></tr>;
          })}</tbody></table>}
        </>}
        {mode==='bulk' && <>
          <select aria-label={w.bulk} value={field} onChange={e=>setField(e.target.value as Field)}>
            {fields.map(k=><option key={k} value={k}>{t.field[k].label}</option>)}
          </select>
          <select aria-label={w.change} value={op} onChange={e=>setOp(e.target.value)}>
            <option value="=">{w.value}</option><option value="%">{w.change}</option>
          </select>
          <input type="number" step="any" aria-label={w.value} value={value} onChange={e=>setValue(e.target.value)}/>
          <button disabled={busy||saving||isDirty||!rows.length||!value||updates.some(u=>u[field]<0)} onClick={()=>void apply()}>{w.apply}</button>
          {error && <p role="alert">{w.failed}</p>}
          {rows.map((b,i)=><p key={b.id}>{b.id} · {b[field]} → {updates[i][field]}</p>)}
        </>}
      </div>
    </div>}
  </dialog>;
}
