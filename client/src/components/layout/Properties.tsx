/**
 * @fileoverview Properties panel — block field editor.
 *
 * Block definitions use drafts; icon image writes are immediate and backed up.
 *
 * ## Improvements
 * - **Override vanilla**: vanilla blocks now have an explicit "Override"
 *   button that promotes them to the custom file without requiring a save.
 *   This enables deep modding of vanilla block definitions.
 * - **Conditional sections**: Light Color and Variants are hidden when not
 *   relevant (no lightSource, empty variant lists), keeping the panel compact.
 * - **Conditional Effect Armor**: only shown when at least one armour type
 *   is present in the draft.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

import { PropertyBook, extraPage } from './PropertyBook.js';
import { Action } from '../layout/command.js';
import React from 'react';
import { useBlockStore, type BlockDef } from '../../store/blockStore.js';
import { useCreateBlock, useSaveBlock, useDeleteBlock } from '../../hooks/useApi.js';
import { IconField } from '../editor/IconField.js';
import { displayBlockName } from './blockDisplay.js';
import { BlockIdSelect, Field, VariantSelector } from './propertyControls.js';
import { ExtraPropertiesEditor } from './advancedProperties.js';
import {
  BLOCK_STYLES,
  EFFECT_ARMOR_TYPES,
  LIGHT_PRESETS,
  getIndSidesOptions,
  getSlabOptions,
  getBlockStyleName,
} from './propertyOptions.js';
import { useT } from '../../i18n/index.js';
import { localizeMessage, technicalDetail } from '../../i18n/messages.js';

/**
 * Main properties panel for the selected block draft.
 *
 * The panel connects draft mutations, save/delete hooks, icon picking, and every visible BlockConfig section. It keeps persistence and modal state centralised while smaller controls handle individual field groups.
 *
 * @returns Editable properties form for the active block, or an empty-state message when nothing is selected.
 */

export function Properties() {
  const t             = useT();
  const draft         = useBlockStore(s => s.draft);
  const updateDraft   = useBlockStore(s => s.updateDraft);
  const isDirty       = useBlockStore(s => s.isDirty);
  const selectedBlock = useBlockStore(s => s.selectedBlock);
  const selectBlock   = useBlockStore(s => s.selectBlock);
  const blocks        = useBlockStore(s => s.blocks);
  const { save }      = useSaveBlock();
  const { deleteBlock } = useDeleteBlock();
  const error         = useBlockStore(s => s.error);
  const saving = useBlockStore(s => s.saving);

  const { duplicate } = useCreateBlock();
  const travel = useBlockStore(s => s.travel);
  const undo = useBlockStore(s => s.past.length > 0);
  const redo = useBlockStore(s => s.future.length > 0);
  React.useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('dialog[open]')) return;
      const key = e.key.toLowerCase();
      if (key === 's') {
        e.preventDefault();
        if (isDirty && !saving) void save();
      } else if (['z', 'y'].includes(key) && !(e.target instanceof Element && e.target.closest('input, textarea, [contenteditable]'))) {
        e.preventDefault();
        travel(key === 'y' || e.shiftKey ? 1 : -1);
      }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [isDirty, saving, save, travel]);
  const draftId = draft?.id;
  const blockOptions = React.useMemo(() =>
    blocks.filter(b => b.id !== draftId).sort((a, b) => a.id - b.id), [blocks, draftId]);

  if (!draft) {
    return (
      <aside className="properties empty">
        <div className="properties-placeholder">
          {t.properties.empty}
        </div>
      </aside>
    );
  }

  const errorDetail = error ? technicalDetail(error, t) : null;
  const damageLabels: Record<string, string> = { Heat: t.field.damageHeat, Kinetic: t.field.damageKinetic, EM: t.field.damageEM };
  const isVanilla    = !draft.isCustom;
  const lightHex     = rgbaToHex(draft.lightSourceColor);

  const displayName  = displayBlockName(draft);

  // ── Conditional visibility ──────────────────────────────────────────────
  /** Show Light Color section only when the block is a light source. */
  const showLightColor = draft.lightSource === true;

  /** Show Variants section only when there is at least one variant ID. */
  const hasVariants = draft.slabIds.length > 0 || draft.styleIds.length > 0;

  // ── Handlers ─────────────────────────────────────────────────────────────

  /** Generic text/number field change handler. */
  const onChange = (field: string, value: string | number | boolean) => {
    updateDraft({ [field]: value } as Record<string, unknown>);
  };

  // ── Flag rows ─────────────────────────────────────────────────────────────

  /** Rendering / texture flags — always shown in the Rendering section. */
  const renderingFlags: [keyof BlockDef, keyof typeof t.flag][] = [
    ['sideTexturesPointToOrientation', 'sideTexturesPointToOrientation'],
    ['hasActivationTexture',           'hasActivationTexture'],
    ['extendedTexture4x4',             'extendedTexture4x4'],
    ['onlyDrawnInBuildMode',           'onlyDrawnInBuildMode'],
  ];

  /** General gameplay flags — shown in the Flags section. */
  const generalFlags: [keyof BlockDef, keyof typeof t.flag][] = [
    ['isPlacable',     'isPlacable'],
    ['inShop',         'inShop'],
    ['hasOrientation', 'hasOrientation'],
    ['canActivate',    'canActivate'],
    ['isDeprecated',   'isDeprecated'],
    ['lightSource',    'lightSource'],
    ['transparency',   'transparency'],
    ['door',           'door'],
    ['logicBlock',     'logicBlock'],
    ['animated',       'animated'],
  ];

  const extras=(page:ReturnType<typeof extraPage>)=>{
    const value=Object.fromEntries(Object.entries(draft.extraProperties??{}).filter(([key])=>extraPage(key)===page));
    if(page!=='advanced' && !Object.keys(value).length) return null;
    return <ExtraPropertiesEditor value={value} blocks={blocks}
      onChange={next=>updateDraft({extraProperties:{...draft.extraProperties,...next}})}/>;
  };
  return (
    <aside className="properties">

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className="properties-header">
        <div className="properties-title">
          {displayName}

          {draft.isCustom    && <span className="badge badge-custom">{t.properties.badgeCustom}</span>}

          {draft.isDeprecated && <span className="badge badge-deprecated">{t.properties.badgeDeprecated}</span>}
        </div>
        <div className="quick-tools">
          <Action command="undo" disabled={!undo} title={t.tools.undo} onClick={() => travel(-1)}><img alt="" src="/tools/undo.svg"/></Action>
          <Action command="redo" disabled={!redo} title={t.tools.redo} onClick={() => travel(1)}><img alt="" src="/tools/redo.svg"/></Action>
          <Action command="duplicate" disabled={saving || isDirty} onClick={() => {
            if (window.confirm(t.tools.confirm)) void duplicate(draft.id);
          }}>{t.tools.duplicate}</Action>
        </div>
        <div className="properties-id">
          #{draft.id} · {draft.xmlTypeName}
        </div>
      </div>

      {/* Vanilla notice */}
      {isVanilla && (
        <details className="properties-notice">
          <summary><img src="/tools/warning.svg" alt=""/> {t.properties.subtitleVanilla} · {t.properties.save}</summary>
          {t.properties.vanillaNotice}
        </details>
      )}

      {/* ── Fields ─────────────────────────────────────────────────────── */}
      <PropertyBook key={draft.id} draft={draft} saved={selectedBlock!} content={{
        general: <div data-fields="name description">
          <div data-prop="name"><Field label={t.field.name.label} tooltip={t.field.name.tooltip}>
            <input value={draft.name} onChange={e => onChange('name', e.target.value)} />
          </Field></div>
          <div data-prop="description"><Field label={t.field.description.label} tooltip={t.field.description.tooltip}>
            <textarea value={draft.description} rows={3} onChange={e => onChange('description', e.target.value)} />
          </Field></div>
          <p>{draft.isCustom ? t.properties.subtitleCustom : t.properties.subtitleVanilla}</p>
          <p>{t.ribbon.category} · {String(draft.extraProperties?.InventoryGroup || getBlockStyleName(draft.blockStyle,t))}</p>
        </div>,
        appearance: <div data-fields={['icon blockStyle slab individualSides textureId lodShapeFromFar lightSourceColor',...renderingFlags.map(([k])=>k)].join(' ')}>
          <div data-prop="icon"><Field label={t.field.icon.label} tooltip={t.field.icon.tooltip}>
            <IconField icon={draft.icon} onChange={icon => updateDraft({ icon })} />
          </Field></div>
          <div data-prop="blockStyle"><Field label={t.field.blockStyle.label} tooltip={t.field.blockStyle.tooltip}>
            <select value={draft.blockStyle} onChange={e => onChange('blockStyle', +e.target.value)}>
              {BLOCK_STYLES.map(s => (
                <option key={s} value={s}>{getBlockStyleName(s, t)}</option>
              ))}
            </select>
          </Field></div>
          <div data-prop="slab"><Field label={t.field.slab.label} tooltip={t.field.slab.tooltip}>
            <select value={draft.slab ?? 0} onChange={e => onChange('slab', +e.target.value)}>
              {getSlabOptions(t).map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </Field></div>
          <div data-prop="individualSides"><Field label={t.field.individualSides.label} tooltip={t.field.individualSides.tooltip}>
            <select value={draft.individualSides} onChange={e => onChange('individualSides', +e.target.value)}>
              {getIndSidesOptions(t).map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </Field></div>
          <p>{t.ribbon.textures} · {draft.textureId.join(", ")}</p>
          <div className="flags-grid">
            {renderingFlags.map(([field, labelKey]) => {
              const entry   = t.flag[labelKey];
              const label   = entry.label;
              const tooltip = entry.tooltip;
              return (
                <label key={field as string} className="flag-toggle" title={tooltip}>
                  <input
                    type="checkbox"
                    checked={draft[field] as boolean}
                    onChange={e => onChange(field as string, e.target.checked)}
                  />
                  {label} <span className="field-help" aria-label={tooltip}><img alt="" src="/tools/about.svg"/></span>
                </label>
              );
            })}
          </div>
          <div data-prop="lodShapeFromFar"><Field label={t.field.lodShapeFromFar.label} tooltip={t.field.lodShapeFromFar.tooltip}>
            <input type="number" min={0} value={draft.lodShapeFromFar} onChange={e => onChange('lodShapeFromFar', +e.target.value)} />
          </Field></div>
          {showLightColor && (
          <div>
            <h4>{t.section.lightColor}</h4>
            <Field label={t.field.lightColor.label} tooltip={t.field.lightColor.tooltip}>
              <div className="color-editor">
                <input
                  type="color"
                  value={lightHex}
                  onChange={e => updateDraft({ lightSourceColor: hexToRgba(e.target.value, draft.lightSourceColor[3] ?? 1) })}
                />
                <input
                  className="hex-input"
                  value={lightHex}
                  maxLength={7}
                  onChange={e => {
                    const hex = e.target.value;
                    if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
                      updateDraft({ lightSourceColor: hexToRgba(hex, draft.lightSourceColor[3] ?? 1) });
                    }
                  }}
                />
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={draft.lightSourceColor[3] ?? 1}
                  title={t.field.emissiveIntensity}
                  onChange={e => updateDraft({ lightSourceColor: [...draft.lightSourceColor.slice(0, 3), +e.target.value] })}
                />
              </div>
              <div className="palette-row">
                {LIGHT_PRESETS.map(hex => (
                  <button
                    key={hex}
                    type="button"
                    className="palette-swatch"
                    title={hex}
                    style={{ background: hex }}
                    onClick={() => updateDraft({ lightSourceColor: hexToRgba(hex, draft.lightSourceColor[3] ?? 1) })}
                  />
                ))}
              </div>
            </Field>
            <Field label={t.field.lightRGBI.label} tooltip={t.field.lightRGBI.tooltip}>
              <div className="light-color-row">
                {draft.lightSourceColor.map((v, i) => (
                  <input
                    key={i}
                    type="number"
                    step={0.01}
                    min={0}
                    max={i === 3 ? 2 : 1}
                    value={v}
                    onChange={e => {
                      const colors = [...draft.lightSourceColor];
                      colors[i] = +e.target.value;
                      updateDraft({ lightSourceColor: colors });
                    }}
                  />
                ))}
              </div>
            </Field>
          </div>
        )}


          {extras('appearance')}
        </div>,
        physics: <div data-fields="hp mass volume armor effectArmor">
          <div data-prop="hp"><Field label={t.field.hp.label}    tooltip={t.field.hp.tooltip}>
            <input type="number" value={draft.hp}     min={0}           onChange={e => onChange('hp',     +e.target.value)} />
          </Field></div>
          <div data-prop="mass"><Field label={t.field.mass.label}  tooltip={t.field.mass.tooltip}>
            <input type="number" value={draft.mass}   step={0.01} min={0} onChange={e => onChange('mass',   +e.target.value)} />
          </Field></div>
          <div data-prop="volume"><Field label={t.field.volume.label} tooltip={t.field.volume.tooltip}>
            <input type="number" value={draft.volume} step={0.01} min={0} onChange={e => onChange('volume', +e.target.value)} />
          </Field></div>
          <div data-prop="armor"><Field label={t.field.armor.label} tooltip={t.field.armor.tooltip}>
            <span className="with-unit"><input type="number" value={draft.armor}  step={0.01} min={0} max={1} onChange={e => onChange('armor', +e.target.value)} /><small>{Math.round(draft.armor*100)} %</small></span>
          </Field></div>
          <div data-prop="effectArmor"><Field label={t.field.effectArmor.label} tooltip={t.field.effectArmor.tooltip}>
              <div className="effect-armor-grid">
                {EFFECT_ARMOR_TYPES.map(type => (
                  <label key={type}>
                    <span>{damageLabels[type]}</span>
                    <input
                      type="number"
                      step={0.01}
                      min={0}
                      value={draft.effectArmor?.[type] ?? 0}
                      onChange={e => updateDraft({
                        effectArmor: { ...(draft.effectArmor ?? {}), [type]: +e.target.value },
                      })}
                    />
                  </label>
                ))}
              </div>
            </Field></div>
          {extras('physics')}
        </div>,
        gameplay: <div data-fields={generalFlags.map(([k])=>k).join(' ')}>
          <div className="flags-grid">
            {generalFlags.map(([field, labelKey]) => {
              const entry   = t.flag[labelKey];
              const label   = entry.label;
              const tooltip = entry.tooltip;
              return (
                <label key={field as string} className="flag-toggle" title={tooltip}>
                  <input
                    type="checkbox"
                    checked={draft[field] as boolean}
                    onChange={e => onChange(field as string, e.target.checked)}
                  />
                  {label} <span className="field-help" aria-label={tooltip}><img alt="" src="/tools/about.svg"/></span>
                </label>
              );
            })}
          </div>
          {extras('gameplay')}
        </div>,
        craft: <div data-fields="price">
          <div data-prop="price"><Field label={t.field.price.label} tooltip={t.field.price.tooltip}>
            <span className="with-unit"><input type="number" value={draft.price}  min={0}           onChange={e => onChange('price',  +e.target.value)} /><small>{t.ribbon.credits}</small></span>
          </Field></div>
          {extras('craft')}
        </div>,
        links: <div data-fields="computerReference slabIds styleIds">
          <div data-prop="computerReference"><Field label={t.field.computerRef.label} tooltip={t.field.computerRef.tooltip}>
            <BlockIdSelect blocks={blocks} value={draft.computerReference} onChange={id => onChange('computerReference', id)} allowNone />
          </Field></div>
          {hasVariants && (
          <div>
            <h4>{t.section.variants}</h4>
            {draft.slabIds.length > 0 && (
              <Field label={t.field.slabIds.label} tooltip={t.field.slabIds.tooltip}>
                <VariantSelector ids={draft.slabIds} options={blockOptions} onChange={ids => updateDraft({ slabIds: ids })} />
              </Field>
            )}
            {draft.styleIds.length > 0 && (
              <Field label={t.field.styleIds.label} tooltip={t.field.styleIds.tooltip}>
                <VariantSelector ids={draft.styleIds} options={blockOptions} onChange={ids => updateDraft({ styleIds: ids })} />
              </Field>
            )}
          </div>
        )}
          {extras('links')}
        </div>,
        advanced: <div data-fields="">
          {extras('advanced')}
        </div>,
      }}/>

      {/* Error */}
      {error && <div className="properties-error" role="alert">
        {localizeMessage(error, t)}
        {errorDetail && <details><summary>{t.errors.technicalDetails}</summary>{errorDetail}</details>}
      </div>}

      {/* ── Footer actions ──────────────────────────────────────────────── */}
      <div className="properties-footer">
        {/* Override vanilla — promote a vanilla block to the custom file for deep modding */}
        {isVanilla && (
          <button
            aria-label={t.properties.overrideVanilla} className="btn-secondary btn-override"
            disabled={saving}
            title={t.properties.overrideVanillaTooltip}
            onClick={save}
          >
            <img alt="" src="/tools/duplicate.svg"/><span>{t.properties.overrideVanilla}</span>
          </button>
        )}

        {draft.isCustom && (
          <Action command="delete"
            aria-label={t.properties.delete} className="btn-delete"
            disabled={saving}
            title={t.properties.deleteTooltip(draft.name)}
            onClick={() => {
              if (window.confirm(t.properties.deleteConfirm(draft.name))) deleteBlock(draft);
            }}
          >
            <img alt="" src="/tools/delete.svg"/><span>{t.properties.delete}</span>
          </Action>
        )}
        <button
          title={t.properties.revert} aria-label={t.properties.revert} className="btn-revert"
          disabled={!isDirty || saving}
          onClick={() => selectBlock(selectedBlock)}
        >
          <img alt="" src="/tools/undo.svg"/><span>{t.properties.revert}</span>
        </button>
        <Action command="save"
          aria-label={t.properties.save} className="btn-save"
          disabled={!isDirty || saving}
          onClick={save}
        >
          <img alt="" src="/tools/save.svg"/><span>{t.properties.save}</span>
        </Action>
      </div>

    </aside>
  );
}

/**
 * Convert an RGBA float array to a CSS hex colour string.
 *
 * @param {number[]} rgba RGBA float array from `lightSourceColor`.
 * @returns {string} CSS hex string (e.g. `"#60b8ff"`).
 */
function rgbaToHex(rgba: number[]): string {
  const [r = 1, g = 1, b = 1] = rgba;
  return `#${[r, g, b].map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Convert a CSS hex colour string back to a [R, G, B, alpha] float array.
 *
 * @param {string} hex  CSS hex colour string with or without leading `#`.
 * @param {number} [alpha=1] Alpha/intensity value to use as the 4th channel.
 * @returns {number[]} [R, G, B, alpha] normalised to [0, 1] (alpha may exceed 1).
 */
function hexToRgba(hex: string, alpha = 1): number[] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b, alpha];
}
