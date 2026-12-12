/**
 * @fileoverview Block list sidebar component.
 *
 * Displays all loaded blocks as a scrollable, searchable, filterable card list.
 *
 * ## Features
 *  - **Search** — filters by block name, XML type name, or numeric ID.
 *  - **Toggles** — independently show/hide vanilla, custom, and deprecated blocks.
 *  - **BlockCard** — shows the build-menu icon (from `/api/textures/icon/:id`),
 *    the human-readable display name, the block style, and a custom/deprecated badge.
 *    Icons that fail to load (missing sheet) are hidden gracefully.
 *  - **Footer** — Vanilla/Custom block counts.
 *  - **Loading/error** — passes loading and error state from the block store.
 *
 * ## Display name logic
 * Block names in BlockConfig.xml often include the XML type prefix:
 *  - `"METAL_MESH -- Metal mesh"` → displayed as `"Metal mesh"`
 *  - `"HULL_COLOR_GREY: Grey Hull"` → displayed as `"Grey Hull"`
 * See `displayBlockName()` and `prettifyTypeName()` (local copies of blockDisplay.ts).
 *
 * @author InitSysRev
 * @version 1.0.0
 */

import {useModal} from '../../hooks/useModal.js';
import { Action } from '../layout/command.js';
import { Recovery } from './Recovery.js';
import { useBlocks } from '../../hooks/useApi.js';
import { usePreference } from '../../hooks/usePreference.js';
import { useConfigStore } from '../../store/configStore.js';
import React, { useMemo } from 'react';
import { useBlockStore, type BlockDef } from '../../store/blockStore.js';
import { displayBlockName } from '../layout/blockDisplay.js';
import { useT } from '../../i18n/index.js';
import { getBlockStyleName } from '../layout/propertyOptions.js';
import { localizeMessage, technicalDetail } from '../../i18n/messages.js';

function termTest(term: string) {
  const match = /^(style|texture|icon|id|hp|price|mass)([:<>])(-?\d+(?:\.\d+)?)$/.exec(term);
  if (!match) return ({ name, type, id }: { name: string; type: string; id: string }) =>
    name.includes(term) || type.includes(term) || id.includes(term);
  const [, field, op, raw] = match;
  const n = Number(raw);
  const compare = (value: number) => op === ':' ? value === n : op === '>' ? value > n : value < n;
  return ({ block }: { block: BlockDef }) => field === 'texture' ? block.textureId.some(compare)
    : compare(block[field === 'style' ? 'blockStyle' : field as 'hp' | 'price' | 'mass' | 'icon' | 'id']);
}

// ── Style badge ────────────────────────────────────────────────────────────

/**
 * Badge indicating block origin and state.
 *
 * @component
 */
function BlockBadge({ block }: { block: BlockDef }) {
  const t = useT();
  if (block.isDeprecated) return <span className="badge badge-deprecated"><img alt="" src="/tools/warning.svg"/>{t.properties.badgeDeprecated}</span>;
  if (block.isCustom)     return <span className="badge badge-custom">{t.properties.badgeCustom}</span>;
  return null;
}

// ── Block card ────────────────────────────────────────────────────────────

/**
 * Single block entry in the list.
 *
 * @component
 */
const BlockCard = React.memo(function BlockCard({ block, selected, onSelect, context, dirty, terms }: {
  context:(b:BlockDef)=>void;
  dirty:boolean;
  terms:string[];
  block: BlockDef;
  selected: boolean;
  onSelect: (b: BlockDef) => void;
}) {
  const t = useT();
  const name=displayBlockName(block);
  const iconRevision = useBlockStore(s => s.iconRevision);
  return (
    <button type="button" aria-pressed={selected}
      className={`block-card ${selected ? 'selected' : ''} ${block.isCustom ? 'custom' : ''}`}
      aria-label={name+" · #"+block.id} onClick={() => onSelect(block)}
      onContextMenu={e=>{e.preventDefault();context(block)}}
      title={name+' · #'+block.id+' · '+block.xmlTypeName}
    >
      <span className="block-card-icon">
        <img
          src={`/api/textures/icon/${block.icon}?v=${iconRevision}`}
          alt=""
          loading="lazy"
          onError={e => { e.currentTarget.style.display = 'none'; }}
        />
      </span>
      <span className="block-card-body">
        <span className="card-title"><span className="block-card-name">{highlight(name,terms)}</span>
          <small>#{highlight(String(block.id),terms)}</small></span>
        <span className="block-card-meta">
          {getBlockStyleName(block.blockStyle, t)}
          <BlockBadge block={block} />
          {dirty && <span className="badge draft-badge">{t.recovery.local}</span>}
        </span>
      </span>
    </button>
  );
});

function highlight(name:string,terms:string[]){
  if(!terms.length) return name;
  const lower=name.toLowerCase();
  const result:React.ReactNode[]=[];
  let start=0;
  for(let i=0;i<name.length;i++){
    const term=terms.find(word=>lower.startsWith(word,i));
    if(!term) continue;
    result.push(name.slice(start,i),<mark key={i}>{name.slice(i,i+term.length)}</mark>);
    start=i+term.length;i=start-1;
  }
  return [...result,name.slice(start)];
}

function BlockMenu({block,open,favorite,close,pressed}:{block:BlockDef;open:()=>void;favorite:()=>void;close:()=>void;pressed:boolean}){
  const dialog=useModal();
  const t=useT();
  return <dialog className="block-menu" ref={dialog} onCancel={close} onKeyDown={e=>{if(e.key==='Escape')close()}}>
    <strong>{displayBlockName(block)} · #{block.id}</strong>
    <div role="menu">
      <button role="menuitem" onClick={()=>{close();open()}}>{t.mobile.preview}</button>
      <button role="menuitem" aria-pressed={pressed} onClick={()=>{close();favorite()}}>{t.tools.favorite}</button>
      <button role="menuitem" onClick={close}>{t.iconPicker.closeLabel}</button>
    </div>
  </dialog>
}

// ── Sidebar ─────────────────────────────────────────────────────────────────

/**
 * Searchable block navigation sidebar.
 *
 * The sidebar applies text and source/deprecated filters, renders readable names/icons, and updates the selected block in the global store. Selecting an entry creates the draft that the viewer and properties panel edit.
 *
 * @returns Filter controls and block selection list.
 */

export function Sidebar({ onBlockOpen }: { onBlockOpen?: () => void }) {
  const t          = useT();
  const blocks       = useBlockStore(s => s.blocks);
  const selectedBlock = useBlockStore(s => s.selectedBlock);
  const filter       = useBlockStore(s => s.filter);
  const setFilter    = useBlockStore(s => s.setFilter);
  const loading      = useBlockStore(s => s.loading);
  const error        = useBlockStore(s => s.error);
  const detail = error && technicalDetail(error, t);

  const {reload} = useBlocks(false);
  const directory = useConfigStore(s => s.starmadeDir);
  const [stored, save] = usePreference('be.favorites.' + directory, '');
  const favorites = useMemo(() => new Set(stored.split(',').filter(Boolean).map(Number)), [stored]);
  const [view,setView]=usePreference('be.view','list');
  const [grouping,setGrouping]=usePreference('be.categories','0');
  const [target,context]=React.useState<BlockDef>();
  const dirty=useBlockStore(s=>s.isDirty);
  const favorite=(id:number)=>{
    const ids=new Set(favorites);
    if(!ids.delete(id)) ids.add(id);
    save([...ids].join(','));
  };
  const [only, setOnly] = React.useState(false);
  const [back, setBack] = React.useState<number[]>([]);
  const [forward, setForward] = React.useState<number[]>([]);
  const destination = (ids: number[]) => blocks.find(b => b.id === ids.at(-1));
  const previous = destination(back);
  const next = destination(forward);
  const handleSelect = React.useCallback((block: BlockDef, step = 0) => {
    const { selectedBlock, isDirty, selectBlock } = useBlockStore.getState();
    if (block.id !== selectedBlock?.id) {
      if (isDirty && !window.confirm(t.sidebar.discardConfirm)) return;
      if (selectedBlock) {
        const id = selectedBlock.id;
        setBack(ids => step < 0 ? ids.slice(0, -1) : [...ids.slice(-99), id]);
        setForward(ids => step < 0 ? [...ids, id] : step > 0 ? ids.slice(0, -1) : []);
      }
      selectBlock(block);
    }
    onBlockOpen?.();
  }, [onBlockOpen, t]);

  const index = useMemo(() => [...blocks].sort((a, b) => a.id - b.id).map(block => ({
    block, name: block.name.toLowerCase(), type: block.xmlTypeName.toLowerCase(), id: String(block.id),
  })), [blocks]);
  const visible = useMemo(() => {
    const tests = filter.search.toLowerCase().trim().split(/\s+/).map(termTest);
    return index.filter(entry => {
      const {block} = entry;
      if (only && !favorites.has(block.id)) return false;
      if (!filter.showDeprecated && block.isDeprecated) return false;
      if (!filter.showCustom && block.isCustom) return false;
      if (!filter.showVanilla && !block.isCustom) return false;
      return tests.every(test => test(entry));
    });
  }, [index, filter, only, favorites]);
  const categories=useMemo(()=>{
    const groups=new Map<string,BlockDef[]>();
    for(const {block} of visible){
      const key=grouping==='1'?String(block.extraProperties.InventoryGroup || getBlockStyleName(block.blockStyle,t)):'';
      if(!groups.has(key)) groups.set(key,[]);
      groups.get(key)!.push(block);
    }
    return [...groups];
  },[visible,grouping,t]);
  const words=useMemo(()=>filter.search.trim().split(/\s+/).filter(Boolean),[filter.search]);
  const terms=useMemo(()=>words.map(w=>w.toLowerCase()),[words]);
  const cards=(list:BlockDef[])=><div className={'cards '+view}>{list.map(block=>
    <BlockCard key={block.id} block={block} selected={selectedBlock?.id===block.id} onSelect={handleSelect}
      dirty={dirty && selectedBlock?.id===block.id} terms={terms} context={context}/>
  )}</div>;
  const customCount = useMemo(() => blocks.filter(b => b.isCustom).length, [blocks]);
  const vanillaCount = blocks.length - customCount;

  return (
    <aside className="sidebar">
      {/* Search */}
      <div className="sidebar-search"><img src="/tools/search.svg" alt=""/>
        <input
          type="text"
          id="catalog-search" placeholder={t.sidebar.searchPlaceholder}
          value={filter.search}
          onChange={e => setFilter({ search: e.target.value })}
        />
      </div>

      <div className="quick-tools">
        <button title={t.tools.back} disabled={!previous} onClick={() => handleSelect(previous!, -1)}><img alt="" src="/tools/previous.svg"/></button>
        <button title={t.tools.forward} disabled={!next} onClick={() => handleSelect(next!, 1)}><img alt="" src="/tools/next.svg"/></button>
        <Action command="favorite" title={t.tools.favorite} disabled={!selectedBlock} aria-pressed={favorites.has(selectedBlock?.id!)}
          onClick={()=>favorite(selectedBlock!.id)}><img alt="" src="/tools/favorite.svg"/></Action>
        <Action command="only" title={t.tools.only} aria-pressed={only} onClick={() => setOnly(!only)}><img alt="" src="/tools/only.svg"/></Action>
        <button title={view==='list'?t.ribbon.grid:t.ribbon.list} onClick={()=>setView(view==='list'?'grid':'list')}>
          <img alt="" src={view==='list'?'/tools/grid.svg':'/tools/list.svg'}/>
        </button>
        <button title={t.ribbon.category} aria-pressed={grouping==='1'} onClick={()=>setGrouping(grouping==='1'?'0':'1')}>
          <img alt="" src="/tools/group.svg"/>
        </button>
        <details><summary aria-label={t.tools.syntax}><img alt="" src="/tools/about.svg"/></summary>
          <div>{t.tools.syntax}<br/><code>style:3 mass&gt;0.5 hp&lt;100 texture:6 price:100 icon:1 id:1</code></div>
        </details>
      </div>
      {/* Filters */}
      <div className="sidebar-filters" id="catalog-filters" tabIndex={-1}>
        <label>
          <input type="checkbox" checked={filter.showVanilla}    onChange={e => setFilter({ showVanilla: e.target.checked })} />
          {t.sidebar.filterVanilla(vanillaCount)}
        </label>
        <label>
          <input type="checkbox" checked={filter.showCustom}     onChange={e => setFilter({ showCustom: e.target.checked })} />
          {t.sidebar.filterCustom(customCount)}
        </label>
        <label>
          <input type="checkbox" checked={filter.showDeprecated} onChange={e => setFilter({ showDeprecated: e.target.checked })} />
          {t.sidebar.filterDeprecated}
        </label>
      </div>

      <div className="filter-chips">
        {words.map((word,i)=><button key={i} title={word} onClick={()=>setFilter({search:words.filter((_,n)=>n!==i).join(' ')})}>{word}<img alt="" src="/tools/close.svg"/></button>)}
        {only && <button aria-label={t.advanced.clear+' · '+t.tools.only} onClick={()=>setOnly(false)}>{t.tools.only}<img alt="" src="/tools/close.svg"/></button>}
        {([['showCustom',t.sidebar.filterCustom(customCount)],['showVanilla',t.sidebar.filterVanilla(vanillaCount)],['showDeprecated',t.sidebar.filterDeprecated]] as const).map(([key,label])=>
          filter[key]===(key==='showDeprecated') && <button key={key} onClick={()=>setFilter({[key]:!filter[key]})}>
            {filter[key]?'+':'−'} {label}<img alt="" src="/tools/close.svg"/></button>)}
      </div>
      {target && <BlockMenu block={target} open={()=>handleSelect(target)} pressed={favorites.has(target.id)}
        close={()=>context(undefined)} favorite={()=>favorite(target.id)}/>}
      {/* Status */}
      {loading && <div className="sidebar-status">{t.sidebar.loading}</div>}
      {error && <div className="sidebar-status error">{localizeMessage(error, t)}
        {detail && <details><summary>{t.errors.technicalDetails}</summary><div>{detail}</div></details>}
      </div>}

      {/* List */}
      <div className="sidebar-list">
        {categories.map(([name,list])=>name?
          <details className="category" key={name} open><summary><span>{name}</span> · {list.length}</summary>{cards(list)}</details>
          :<React.Fragment key={name}>{cards(list)}</React.Fragment>)}
        {!loading && visible.length === 0 && (
          <div className="sidebar-empty">{t.sidebar.empty}</div>
        )}
      </div>

      <Recovery directory={directory} reload={reload} />
      {/* Footer */}
      <div className="sidebar-footer">
        {t.sidebar.footer(vanillaCount, customCount)}
      </div>
    </aside>
  );
}
