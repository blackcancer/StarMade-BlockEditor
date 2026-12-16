/** @fileoverview Keyboard and touch command ribbon for the BlockEditor workspace. */
import {useEffect, useState} from 'react';
import {Manual, type ManualProps} from './Manual.js';
import {AtlasPicker} from '../editor/AtlasPicker.js';
import {flushSync} from 'react-dom';
import {usePreference} from '../../hooks/usePreference.js';
import {useModal} from '../../hooks/useModal.js';
import {useT} from '../../i18n/index.js';
import {useCommands} from './command.js';
import {Session, type Section} from './Workshop.js';
import type {WorkspacePanel} from './MobileNavigation.js';

type Props = {
  compact:boolean;
  wide:boolean;
  panel:(name:WorkspacePanel)=>void;
  preview:()=>void;
  reload:()=>void;
};
type Help = 'keys'|'manual'|'about';

function Guide({page,close,...manual}:{page:Help;close:()=>void} & ManualProps) {
  const t=useT(), r=t.ribbon;
  const dialog=useModal();
  return <dialog ref={dialog} className="workshop ribbon-help" data-page={page} onCancel={close} aria-label={r[page]}>
    <div className="workshop-bar"><strong>{r[page]}</strong>
      <button onClick={close}>{t.iconPicker.closeLabel}</button>
    </div>
    {page==='manual' && <Manual {...manual}/>}
    {page==='keys' && <dl>
      {[[r.save,'Ctrl / ⌘ + S'],[t.tools.undo,'Ctrl / ⌘ + Z'],[t.tools.redo,'Ctrl / ⌘ + Y'],[r.manual,'F1']].map(([label,key])=>
        <div key={key}><dt>{label}</dt><dd><kbd>{key}</kbd></dd></div>)}
    </dl>}
    {page==='about' && <><p>{t.app.title} · {t.app.subtitle}</p><p>StarMade-Decoder 2.5.4 · StarMade-3D 1.5.0</p></>}
  </dialog>;
}

/** Reuse the mounted actions so keyboard, panel and ribbon operations share the same guards. */
export function Ribbon({compact,wide,panel,preview,reload}:Props) {
  const t=useT(), r=t.ribbon;
  const targets=useCommands();
  const [pins,setPins]=usePreference('be.quick','');
  const [tab,select]=useState(0);
  const [stored,persist]=usePreference('be.ribbon.folded','0');
  const [landscape,setLandscape]=useState(window.innerHeight<=500);
  const [temporary,setTemporary]=useState('1');
  useEffect(()=>{
    const resize=()=>{
      setLandscape(window.innerHeight<=500);
      setTemporary('1');
    };
    window.addEventListener('resize',resize);
    return ()=>window.removeEventListener('resize',resize);
  },[]);
  const short=compact && landscape;
  const collapsed=(short?temporary:stored)==='1';
  const fold=short?setTemporary:persist;
  const [section,open]=useState<Section>();
  const [help,guide]=useState<Help>();
  const [context,setContext]=useState('manual');
  const [atlas,setAtlas]=useState<'import'|'slots'>();
  const [projectFocus,setProjectFocus]=useState('');
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.key==='F1' && !document.querySelector('dialog[open]')){
        e.preventDefault();
        const contexts=[
          ['.icon-field,.resource-actions,[data-tool=generate]','generate'],
          ['.face-selector,[data-tool=faces]','faces'],
          ['.active-preview-row,[data-tool=light]','light'],
          ['.viewer-column,[data-tool=camera]','camera'],
          ['.recovery,.recovery-toggle','recovery'],
          ['.sidebar,#catalog-search,#catalog-filters','search'],
          ['#props-links','references'],['#props-craft','group'],['#props-advanced','advanced'],
          ['.properties,#panel-properties','properties'],['.header-settings','tune'],
          ['.quick-config','pin'],['.workshop-open','diagnostics']
        ];
        const focused=document.activeElement!;
        setContext(contexts.find(([selector])=>focused.closest(selector))?.[1]??'manual');
        guide('manual');
      }
    };
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  },[]);
  useEffect(()=>{
    if(section==='project' && projectFocus) document.getElementById(projectFocus)!.focus();
  },[section,projectFocus]);

  function reveal(name:WorkspacePanel) {
    // Make the destination visible before a native dialog or file picker claims focus.
    flushSync(()=>panel(name));
  }
  function focus(name:WorkspacePanel,id:string){
    reveal(name);
    document.getElementById(id)!.focus();
  }
  function button(icon:string,label:string,run:()=>void,disabled=false,tip=label,pressed?:React.AriaAttributes['aria-pressed']){
    return <button type="button" key={icon} data-tool={icon} title={tip} data-hint={tip} disabled={disabled}
      aria-pressed={pressed} onClick={run}><img src={'/tools/'+icon+'.svg'} alt=""/>{label}</button>;
  }
  function action(key:keyof typeof targets,label:string,destination?:WorkspacePanel,tip=label){
    const target=targets[key];
    return button(key,label,()=>{
      if(destination) {
        reveal(destination);
        if(['pick','generate','import','restore','batch'].includes(key)) {
          flushSync(()=>window.dispatchEvent(new Event('be-show-icons')));
        }
        target!.button.focus();
      }
      target!.button.click();
    },!target || target.disabled,tip,target?.pressed);
  }
  function project(id=''){
    setProjectFocus(id);
    open('project');
  }
  const projects=button('project',t.project.title,()=>project());
  const compare=button('compare',t.workbench.compare,()=>open('compare'));
  const bulk=button('bulk',t.workbench.bulk,()=>open('bulk'));
  const search=button('search',r.search,()=>focus('blocks','catalog-search'),false,t.tools.syntax);
  const tabs=[
    {label:r.file,groups:[
      [action('new',r.new,undefined,t.app.newBlockTooltip+' · '+r.file),button('open',r.open,()=>project()),action('save',r.save,undefined,'Ctrl / ⌘ + S')],
      [button('import',r.import,()=>project('project-import'),false,t.project.import),button('export',r.export,()=>project('project-name'),false,t.project.export)],
      [action('recovery',t.recovery.title,'blocks'),button('reload',t.app.reload.replace('↺ ',''),reload,false,t.app.reloadTooltip)]
    ]},
    {label:r.edit,groups:[
      [action('undo',t.tools.undo,undefined,'Ctrl / ⌘ + Z'),action('redo',t.tools.redo,undefined,'Ctrl / ⌘ + Y')],
      [action('duplicate',t.tools.duplicate,'properties',t.tools.confirm),action('delete',r.remove,'properties')],[bulk]
    ]},
    {label:t.mobile.blocks,groups:[
      [search,button('filters',r.filters,()=>focus('blocks','catalog-filters'))],
      [action('favorite',t.tools.favorite,'blocks'),action('only',t.tools.only,'blocks')],
      [compare,button('properties',t.mobile.properties,()=>focus('properties','panel-properties'))]
    ]},
    {label:r.textures,groups:[
      [action('atlas',r.atlas,'preview',t.faceSelector.manageatlas),
       button('import',r.import,()=>setAtlas('import'),false,t.atlasPicker.importFull),
       button('slots',r.slots,()=>setAtlas('slots'),false,t.atlasPicker.advancedSummary)],
      [button('faces',t.faceSelector.label,()=>focus('preview','texture-faces'),!targets.all,t.faceSelector.hint),
       action('all',t.graphics.all,'preview')]
    ]},
    {label:r.icons,groups:[
      [action('pick',t.properties.pickIcon,'properties',t.properties.pickIconTooltip),
       action('generate',r.generate,'properties',t.properties.generateIcon)],
      [action('import',r.import,'properties',t.properties.iconWriteNotice),action('restore',r.restore,'properties',t.properties.restoreIcon)],
      [action('batch',r.batch,'properties',t.graphics.batch)]
    ]},
    {label:r.view,groups:[
      [button('camera',r.camera,()=>{reveal('preview');window.dispatchEvent(new Event('be-reset-camera'))})],
      [action('previous',t.viewer.prevOrientation,'preview'),action('next',t.viewer.nextOrientation,'preview')],
      [action('light',t.viewer.lightPreview,'preview',t.viewer.activePreviewTooltip)],
      [button('layout',compact?t.mobile.preview:wide?r.layout:r.focus,preview)]
    ]},
    {label:r.tools,groups:[
      [button('diagnostics',t.workbench.diagnostics,()=>open('diagnostics')),
       button('references',t.workbench.dependencies,()=>open('references'))],
      [projects,button('migration',t.project.migration,()=>project('project-import'))]
    ]},
    {label:t.project.help,groups:[
      [button('manual',r.manual,()=>{setContext('manual');guide('manual')},false,'F1'),button('keys',r.keys,()=>guide('keys'))],
      [button('about',r.about,()=>guide('about'))]
    ]}
  ];
  const commands=tabs.flatMap(({groups},i)=>groups.flat().map(item=>({
    item,tab:i,id:i+'-'+item.key, title:r.quick+' · '+item.props.children[1]
  })));
  const pinned=new Set(pins.split(',').filter(Boolean));
  function activate(i:number){select(i);fold('0')}
  return <nav className="ribbon" aria-label={r.title}>
    <div className="ribbon-head">
      <details className="quick-config">
        <summary title={r.quick} aria-label={r.quick}><img alt="" src="/tools/pin.svg"/></summary>
        <div>{commands.map(({id,title,item})=><label key={id}>
          <input type="checkbox" aria-label={title} checked={pinned.has(id)} onChange={()=>{
            if(!pinned.delete(id)) pinned.add(id);
            setPins([...pinned].join(','));
          }}/>
          {tabs[Number(id.split('-')[0])].label} · {item.props.children[1]}
        </label>)}</div>
      </details>
      <div className="pinned">{commands.filter(c=>pinned.has(c.id)).map(({id,item,title})=>
        <button key={id} title={title} aria-label={title} disabled={item.props.disabled} onClick={item.props.onClick}>
          {item.props.children[0]}
        </button>)}</div>
      <div className="ribbon-tabs" role="radiogroup" aria-label={r.title}>
        {tabs.map(({label},i)=><label key={i}>
          <input type="radio" name="ribbon" checked={i===tab} readOnly onDoubleClick={()=>fold("1")} onClick={()=>activate(i)} aria-controls="ribbon-bar"/>
          {label}
        </label>)}
      </div>
      <button className="ribbon-fold" aria-label={collapsed?r.expand:r.fold} title={collapsed?r.expand:r.fold} aria-expanded={!collapsed}
        aria-controls="ribbon-bar" onClick={()=>fold(collapsed?'0':'1')}><img alt="" src="/tools/fold.svg"/></button>
    </div>
    <div id="ribbon-bar" hidden={collapsed} key={tab}>
      {!collapsed && tabs[tab].groups.map((group,i)=><div className="ribbon-group" key={i}>{group}</div>)}
    </div>
    {section && <Session initial={section} reload={reload} close={()=>open(undefined)}/>}
    {help && <Guide context={context} page={help} close={()=>guide(undefined)} tabs={tabs.map(tab=>tab.label)}
      commands={commands.map(({item,tab,id})=>({id,tab,label:item.props.children[1],hint:item.props.title}))}
      jump={index=>{
      flushSync(()=>{guide(undefined);activate(index)});
      document.querySelectorAll<HTMLInputElement>('.ribbon-tabs input')[index].focus();
    }}/>}
    {atlas && <AtlasPicker selectedTileId={1792} start={atlas} onClose={()=>setAtlas(undefined)}/>}
  </nav>;
}
