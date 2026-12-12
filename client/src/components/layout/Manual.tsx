/** @fileoverview Searchable in-app workflows with non-destructive ribbon navigation. */
import {useRef, useState} from 'react';
import {helpIndex, type CommandInfo} from './helpIndex.js';
import {useBlockStore} from '../../store/blockStore.js';
import {useLocale, useT} from '../../i18n/index.js';

function normalize(text:string){
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
}

/** Data shared by the help dialog and ribbon. */
export type ManualProps={tabs:string[];jump:(index:number)=>void;commands:CommandInfo[]};

/** Match localized instructions and command names without changing the open block. */
export function Manual({tabs,jump,commands}:ManualProps){
  const t=useT(), h=t.manual, r=t.ribbon;
  const {locale}=useLocale();
  const captions:Record<string,[string,string]>={
    manual:[r.new,r.save], search:[r.search,r.filters], properties:[r.find,r.jump],
    faces:[t.graphics.all,t.face.front], generate:[t.properties.pickIcon,t.properties.generateIcon],
    camera:[r.camera,t.viewer.nextOrientation], mobile:[t.mobile.blocks,t.mobile.properties],
    diagnostics:[t.workbench.diagnostics,t.workbench.dependencies],project:[t.project.save,t.project.export],
    recovery:[t.recovery.changes,t.recovery.backups],tune:[t.app.textureResolution,t.app.language],
    pin:[r.quick,r.file],keys:[r.manual,r.keys],grid:[r.grid,r.category],new:[t.tools.undo,t.tools.duplicate],
    save:[t.properties.revert,t.properties.save],atlas:[t.atlasPicker.importFull,r.slots],
    pick:[t.properties.restoreIcon,t.graphics.batch],layout:[t.viewer.lightPreview,r.focus],
    light:[t.viewer.orientation,t.viewer.activationTexturePreview],compare:[t.workbench.compare,t.workbench.export],
    bulk:[t.workbench.bulk,t.workbench.value],migration:[t.project.title,t.project.migration],
    references:[r.jump,r.links],group:[r.jump,r.craft],advanced:[r.jump,r.advanced],
    warning:[t.workbench.diagnostics,t.workbench.search]
  };
  function screenshot(name:string){
    const labels=captions[name];
    return <figure>
      <a href={'/help/'+locale+'/'+name+'.png'} target="_blank" rel="noopener noreferrer">
        <img loading="lazy" src={'/help/'+locale+'/'+name+'.png'} alt={labels.join(' · ')}/>
      </a>
      <figcaption>{labels.map((label,i)=><span key={i}><b>{i+1}</b>{label}</span>)}</figcaption>
    </figure>;
  }
  const [query,search]=useState('');
  const input=useRef<HTMLInputElement>(null);
  const results=useRef<HTMLDivElement>(null);
  const [category,choose]=useState('all');
  const extra=useBlockStore(state=>state.draft?.extraProperties);
  const topics=helpIndex(t,commands,Object.keys(extra??{}));
  const categories=['all','workflows','commands','fields','errors'] as const;
  const words=normalize(query.trim()).split(/\s+/);
  const matches=topics.filter(({title,tab,steps,category:group,icon})=>{
    if(category!=='all' && group!==category) return false;
    const labels=group==='workflows' ? captions[icon] : [];
    const text=normalize([title,tabs[tab],...steps,...labels].join(' '));
    return words.every(word=>text.includes(word));
  });
  function filter(value:string){
    search(value);
    results.current!.scrollTop=0;
  }
  return <>
    <div className="manual-search">
      <select aria-label={h.all} value={category} onChange={event=>{
        choose(event.target.value); results.current!.scrollTop=0;
      }}>
        {categories.map(id=><option key={id} value={id}>{h[id]}</option>)}
      </select>
      <input ref={input} type="search" aria-label={h.search} placeholder={r.search}
        value={query} onChange={event=>filter(event.target.value)}/>
      <button aria-label={h.clear} title={h.clear} disabled={!query} onClick={()=>{
        filter(''); input.current!.focus();
      }}><img src="/tools/close.svg" alt=""/></button>
      <span role="status">{matches.length ? matches.length+' / '+topics.length : h.none}</span>
    </div>
    <div className="manual-cards" ref={results}>
      {matches.map(({icon,title,tab,steps,category:group},i)=>
        <article key={i} data-group={group}>
          <h3><img src={'/tools/'+(icon==='advanced'?'properties':icon)+'.svg'} alt=""/>{title}</h3>
          {group==='workflows' && screenshot(icon)}
          <ol>{steps.map((step,n)=><li key={n}>{step}</li>)}</ol>
          {group==='workflows' && icon==='camera' && screenshot('mobile')}
          {group!=='fields' && <button onClick={()=>jump(tab)}>{h.open} · {tabs[tab]}</button>}
        </article>)}
    </div>
  </>;
}
