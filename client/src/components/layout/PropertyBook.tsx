/** @fileoverview Section navigation, draft differences and local per-property restoration. */
import {flushSync} from "react-dom";
import {useEffect,useState} from 'react';
import {usePreference} from '../../hooks/usePreference.js';
import {useBlockStore,type BlockDef} from '../../store/blockStore.js';
import {useT} from '../../i18n/index.js';
import {EXTRA_PROPERTY_GROUPS, labelForExtraPropertyL10n} from './propertyOptions.js';

const sections=['general','appearance','physics','gameplay','craft','links','advanced'] as const;
type Page=typeof sections[number];
const groups:Record<string,Page>={
  'Resources / Recipes':'craft','Factory / Production':'craft','Collision / Physical':'physics',
  'Controllers':'links','Chambers':'links','LOD / Mesh':'appearance','Logic / Gameplay':'gameplay'
};
const locations=new Map(EXTRA_PROPERTY_GROUPS.flatMap(g=>g.keys.map(k=>[k,groups[g.title]] as const)));
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

/** Partition keys without dropping XML fields owned by a different editor. */
export function extraPage(key:string):Page {
  return locations.get(key) ?? 'advanced';
}

/** Render the draft without remounting file pickers when a section is collapsed. */
export function PropertyBook({draft,saved,content}:{
  draft:BlockDef; saved:BlockDef; content:Record<Page,React.ReactElement>
}){
  const t=useT(),r=t.ribbon;
  const [query,search]=useState('');
  const [folded,store]=usePreference('be.closed','');
  const [base,compare]=useState<BlockDef|null|'error'|'loading'>();
  const closed=new Set(folded.split(',').filter(Boolean));
  const term=query.trim().toLowerCase();
  const matches=(s:string)=>s.toLowerCase().includes(term);
  const dictionary:Record<string,string|{label:string}>={...t.field,...t.flag,computerReference:t.field.computerRef,lightSourceColor:t.field.lightColor};
  const update=useBlockStore(s=>s.updateDraft);
  const jump=(id:string)=>{
    flushSync(()=>{closed.delete(id);store([...closed].join(','));search('')});
    document.getElementById('props-'+id)!.focus();
  };
  useEffect(()=>{
    const icons=()=>{search('');store(folded.split(',').filter(k=>k!=='appearance').join(','))};
    window.addEventListener('be-show-icons',icons);
    return ()=>window.removeEventListener('be-show-icons',icons);
  },[folded]);
  async function toggle(){
    if(base!==undefined) return compare(undefined);
    if(!draft.isCustom) return compare(saved);
    compare('loading');
    try{
      const response=await fetch('/api/blocks/'+draft.id+'/vanilla');
      if(!response.ok) throw new Error();
      compare(await response.json());
    }catch{compare('error')}
  }
  const sources:[string,BlockDef][]=[[t.recovery.current,saved]];
  if(base && typeof base==='object') sources.push(['Vanilla',base]);
  const extra=new Set(sources.flatMap(([,block])=>Object.keys(block.extraProperties??{})).concat(Object.keys(draft.extraProperties??{})));
  const changes=(key:string,xml:boolean)=>sources.map(([label,source])=>{
    const value=xml?source.extraProperties?.[key]:source[key as keyof BlockDef];
    const current=xml?draft.extraProperties?.[key]:draft[key as keyof BlockDef];
    if(equal(value,current)) return null;
    const restore=()=>{
      let patch:Partial<BlockDef>={[key]:value};
      if(xml){
        const copy={...draft.extraProperties};
        if(value===undefined) delete copy[key]; else copy[key]=value;
        patch={extraProperties:copy};
      }
      update(patch);
      useBlockStore.getState().setDirty(!equal({...draft,...patch},saved));
    };
    return <button data-restore={key} className="restore-prop" key={label+key} type="button" title={label+' · '+key} onClick={restore}>
      <img alt="" src="/tools/undo.svg"/> {key} · {label} · {JSON.stringify(value)??'—'}
    </button>;
  });
  const pages=sections.map(id=>{
    const el=content[id];
    const keys:string[]=el.props['data-fields'].split(' ').filter(Boolean);
    const extras=[...extra].filter(k=>extraPage(k)===id);
    const names=keys.map(k=>dictionary[k]).map(field=>typeof field==='object'?field.label:'');
    const found=matches([r[id],...keys,...names,...extras,...extras.map(k=>labelForExtraPropertyL10n(k,t))].join(' '));
    const expanded=!!term || !closed.has(id);
    const changed=keys.filter(k=>!equal(draft[k as keyof BlockDef],saved[k as keyof BlockDef]));
    return <section key={id} id={'props-'+id} tabIndex={-1} hidden={!found} data-changed={changed.join(' ')}>
      <h4><button type="button" aria-expanded={expanded} onClick={()=>{
        search('');
        if(expanded) closed.add(id);else closed.delete(id);
        store([...closed].join(','));
      }}>{r[id]}<img src="/tools/fold.svg" alt=""/></button></h4>
      <div hidden={!expanded}>
        {keys.map(k=>changes(k,false))}{extras.map(k=>changes(k,true))}
        {el}
      </div>
    </section>
  });
  return <>
    <div className="property-nav">
      <input type="search" aria-label={r.find} placeholder={r.search} value={query} onChange={e=>search(e.target.value)}/>
      <select title={r.jump} aria-label={r.jump} value="" onChange={e=>jump(e.target.value)}>
        <option value="" disabled>{t.mobile.properties}</option>
        {sections.map(id=><option key={id} value={id}>{r[id]}</option>)}
      </select>
      <button aria-label={t.recovery.compare} title={t.recovery.compare} aria-pressed={base!==undefined} disabled={base==='loading'} onClick={toggle}><img alt="" src="/tools/compare.svg"/></button>
    </div>
    <div className="properties-body">
      {base===null && <p>{r.noBase}</p>}
      {base==='error' && <p>{t.recovery.error}</p>}
      {pages.every(page=>page.props.hidden) && <p>{t.advanced.noMatch(query)}</p>}
      {pages}
    </div>
  </>;
}
