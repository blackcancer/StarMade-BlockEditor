/** @fileoverview Searchable in-app workflows with non-destructive ribbon navigation. */
import {useLayoutEffect, useRef, useState} from 'react';
import {helpIndex, type CommandInfo} from './helpIndex.js';
import {useBlockStore} from '../../store/blockStore.js';
import {useLocale, useT} from '../../i18n/index.js';

function normalize(text:string){
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
}

/** Data shared by the help dialog and ribbon. */
export type ManualProps={context:string;tabs:string[];jump:(index:number)=>void;commands:CommandInfo[]};

/** Match localized instructions and command names without changing the open block. */
export function Manual({tabs,jump,commands,context}:ManualProps){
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
  const reader=useRef<HTMLDivElement>(null);
  const current=useRef<HTMLButtonElement>(null);
  const [expanded,expand]=useState(false);
  const extra=useBlockStore(state=>state.draft?.extraProperties);
  const topics=helpIndex(t,commands,Object.keys(extra??{}));
  const categories=['workflows','commands','fields','errors'] as const;
  const [selected,select]=useState(()=>topics.findIndex(topic=>topic.icon===context));
  const words=normalize(query.trim()).split(/\s+/);
  const matches=topics.map((topic,id)=>({...topic,id})).filter(({title,tab,steps,category,icon})=>{
    const labels=category==='workflows' ? captions[icon] : [];
    const text=normalize([title,tabs[tab],...steps,...labels].join(' '));
    return words.every(word=>text.includes(word));
  });
  const position=Math.max(0,matches.findIndex(topic=>topic.id===selected));
  const active=matches[position];
  useLayoutEffect(()=>{
    reader.current!.scrollTop=0;
    current.current?.scrollIntoView?.({block:'nearest'});
  },[active?.id,expanded,query]);
  function visit(id:number){
    select(id);
    expand(false);
    reader.current!.scrollTop=0;
  }
  return <>
    <div className="manual-search">
      <button className="manual-toggle" aria-controls="help-index" aria-expanded={expanded}
        onClick={()=>expand(!expanded)}>{h.contents}</button>
      <input ref={input} type="search" aria-label={h.search} placeholder={r.search} value={query}
        onChange={event=>search(event.target.value)}/>
      <button aria-label={h.clear} title={h.clear} disabled={!query} onClick={()=>{
        search(''); input.current!.focus();
      }}><img src="/tools/close.svg" alt=""/></button>
      <span role="status">{matches.length ? matches.length+' / '+topics.length : h.none}</span>
    </div>
    <div className="manual-body" data-expanded={expanded}>
      <nav id="help-index" aria-label={h.contents}>
        {categories.map(category=>{
          const pages=matches.filter(topic=>topic.category===category);
          return pages.length>0 && <section key={category} data-section={category}>
            <h4>{h[category]} <small>{pages.length}</small></h4>
            {pages.map(page=><button key={page.id} ref={page===active?current:null}
              aria-current={page===active?'page':undefined} onClick={()=>visit(page.id)}>
              {category==='commands' && <small>{tabs[page.tab]} · </small>}{page.title}
            </button>)}
          </section>;
        })}
      </nav>
      <div className="manual-reader" ref={reader} tabIndex={0}>
        {active && <article data-group={active.category}>
          <div className="manual-trail">{h[active.category]} · {position+1} / {matches.length}</div>
          <h3><img src={'/tools/'+(active.icon==='advanced'?'properties':active.icon)+'.svg'} alt=""/>{active.title}</h3>
          {active.category==='workflows' && screenshot(active.icon)}
          <ol>{active.steps.map((step,n)=><li key={n}>{step}</li>)}</ol>
          {active.category==='workflows' && active.icon==='camera' && screenshot('mobile')}
          {active.category!=='fields' && <button onClick={()=>jump(active.tab)}>{h.open} · {tabs[active.tab]}</button>}
        </article>}
      </div>
      {active && <div className="manual-pager">
        <button aria-label={h.previous} disabled={!position} onClick={()=>visit(matches[position-1].id)}>‹ {h.previous}</button>
        <button aria-label={h.next} disabled={position===matches.length-1} onClick={()=>visit(matches[position+1].id)}>{h.next} ›</button>
      </div>}
    </div>
  </>;
}
