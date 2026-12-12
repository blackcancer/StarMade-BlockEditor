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
  if (block.isDeprecated) return <span className="badge badge-deprecated">⚠ {t.properties.badgeDeprecated}</span>;
  if (block.isCustom)     return <span className="badge badge-custom">★ {t.properties.badgeCustom}</span>;
  return null;
}

// ── Block card ────────────────────────────────────────────────────────────

/**
 * Single block entry in the list.
 *
 * @component
 */
const BlockCard = React.memo(function BlockCard({ block, selected, onSelect }: {
  block: BlockDef;
  selected: boolean;
  onSelect: (b: BlockDef) => void;
}) {
  const t = useT();
  const iconRevision = useBlockStore(s => s.iconRevision);
  return (
    <button type="button" aria-pressed={selected}
      className={`block-card ${selected ? 'selected' : ''} ${block.isCustom ? 'custom' : ''}`}
      onClick={() => onSelect(block)}
      title={getBlockStyleName(block.blockStyle, t)}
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
        <span className="block-card-name">{displayBlockName(block)}</span>
        <span className="block-card-meta">
          {getBlockStyleName(block.blockStyle, t)}
          <BlockBadge block={block} />
        </span>
      </span>
    </button>
  );
});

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
  const customCount = useMemo(() => blocks.filter(b => b.isCustom).length, [blocks]);
  const vanillaCount = blocks.length - customCount;

  return (
    <aside className="sidebar">
      {/* Search */}
      <div className="sidebar-search">
        <input
          type="text"
          id="catalog-search" placeholder={t.sidebar.searchPlaceholder}
          value={filter.search}
          onChange={e => setFilter({ search: e.target.value })}
        />
      </div>

      <div className="quick-tools">
        <button title={t.tools.back} disabled={!previous} onClick={() => handleSelect(previous!, -1)}>←</button>
        <button title={t.tools.forward} disabled={!next} onClick={() => handleSelect(next!, 1)}>→</button>
        <Action command="favorite" title={t.tools.favorite} disabled={!selectedBlock} aria-pressed={favorites.has(selectedBlock?.id!)}
          onClick={() => {
            const ids = new Set(favorites);
            if (!ids.delete(selectedBlock!.id)) ids.add(selectedBlock!.id);
            save([...ids].join(','));
          }}>★</Action>
        <Action command="only" title={t.tools.only} aria-pressed={only} onClick={() => setOnly(!only)}>★≡</Action>
        <details><summary aria-label={t.tools.syntax}>?</summary>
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

      {/* Status */}
      {loading && <div className="sidebar-status">{t.sidebar.loading}</div>}
      {error && <div className="sidebar-status error">{localizeMessage(error, t)}
        {detail && <details><summary>{t.errors.technicalDetails}</summary><div>{detail}</div></details>}
      </div>}

      {/* List */}
      <div className="sidebar-list">
        {visible.map(({ block }) => (
          <BlockCard
            key={block.id}
            block={block}
            selected={selectedBlock?.id === block.id}
            onSelect={handleSelect}
          />
        ))}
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
