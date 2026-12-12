/**
 * @fileoverview Edit the six displayed block faces through StarMade's native orientation mapping.
 * Single-side mode shares all faces; three-side mode separates top, bottom and the four lateral faces.
 * The native adapter expands sparse texture arrays and maps displayed sides back to stored slots.
 * Selection highlights the corresponding native surface while the atlas picker is open.
 */

import { Action } from '../layout/command.js';
import React, { useState } from 'react';
import { useBlockStore } from '../../store/blockStore.js';
import { AtlasPicker } from './AtlasPicker.js';
import { useT } from '../../i18n/index.js';
import { assignTexture, selectedTexture } from '../../3d/renderBlock.js';

/**
 * Face labels in textureId array order — localised via useT().
 * The keys in the `face` locale correspond to these indices:
 *   0=front, 1=back, 2=top, 3=bottom, 4=right, 5=left
 */
const FACE_KEYS = ['front', 'back', 'top', 'bottom', 'right', 'left'] as const;
type FaceKey = typeof FACE_KEYS[number];
type FaceIndex = 0 | 1 | 2 | 3 | 4 | 5;

/**
 * Face texture editor shown below the 3D preview.
 *
 * The selector maps `IndividualSides` mode to the correct editable face buttons, opens the atlas picker for the chosen logical face, and writes selected tile IDs back into the active draft. It also provides access to the custom atlas manager from the texture-editing workflow.
 *
 * @returns Face controls and atlas modal state for the active draft, or `null` when no block is selected.
 */

export function FaceSelector() {
  const t              = useT();
  const draft          = useBlockStore(s => s.draft);
  const updateDraft    = useBlockStore(s => s.updateDraft);
  const sheets=useBlockStore(s=>s.faceSheets);
  const active=useBlockStore(s=>s.previewActive);
  const inspect=(inspectFace:number)=>useBlockStore.setState({inspectFace});
  React.useEffect(()=>()=>inspect(-1),[]);
  const highlightFace  = useBlockStore(s => s.highlightFace);
  const orientation = useBlockStore(s => s.orientation);
  const setHighlightFace = useBlockStore(s => s.setHighlightFace);
  const pickerFace = highlightFace as FaceIndex;
  const [all,setAll] = useState(false);
  const [atlasManagerOpen, setAtlasManagerOpen] = useState(false);

  if (!draft) return null;

  /** Open the atlas picker for a face. */
  const openPicker = (face: FaceIndex) => {
    setAll(false);
    setHighlightFace(face);
  };

  const assignTileToFace = (face: FaceIndex, tileId: number) => {
    updateDraft({ textureId: assignTexture(draft, face, orientation, tileId) });
  };

  /** Apply a new tile ID to the selected face. */
  const applyTile = (tileId: number) => {
    if (all) updateDraft({textureId:Array(6).fill(tileId)});
    else assignTileToFace(pickerFace, tileId);
    setAll(false);
    setHighlightFace(-1);
  };

  return (
    <>
      <div className="face-selector">
        <div className="face-selector-label" title={t.graphics.hint}>{t.faceSelector.label}
          <Action command="all" className="btn-secondary" onClick={()=>{setAll(true);setHighlightFace(0)}}>{t.graphics.all}</Action>
        </div>
        <div className="face-selector-grid" id="texture-faces" tabIndex={-1}>
          {FACE_KEYS.map((key, i) => {
            const label = t.face[key as FaceKey];
            const tile=selectedTexture(draft,i,orientation,active);
            const sheet=sheets.get(Math.floor(tile/256));
            return (
              <button
                key={i}
                className={`face-btn ${highlightFace === i ? 'active' : ''}`}
                onClick={() => openPicker(i as FaceIndex)}
                onMouseEnter={()=>inspect(i)} onMouseLeave={()=>inspect(-1)}
                onFocus={()=>inspect(i)} onBlur={()=>inspect(-1)}
                title={label}
              >
                <span className="face-tile" style={{
                  backgroundImage:sheet?'url("'+sheet+'")':'none',
                  backgroundPosition:(tile%16)*100/15+'% '+(Math.floor(tile/16)%16)*100/15+'%'
                }}/>
                <span aria-hidden="true" className="face-btn-id">#{tile}</span>
                <span className="face-btn-label">{label}</span>
              </button>
            );
          })}
        </div>
        <div className="face-import-row">
          <Action command="atlas" type="button" className="btn-secondary" onClick={() => setAtlasManagerOpen(true)}>
            {t.faceSelector.manageatlas}
          </Action>
        </div>
        <div className="face-selector-hint">
          {t.faceSelector.hint}
          {draft.individualSides === 1 && t.faceSelector.hintAllSame}
          {draft.individualSides === 3 && t.faceSelector.hintGrouped}
          {draft.individualSides === 6 && t.faceSelector.hintIndependent}
          {draft.hasActivationTexture && t.faceSelector.hintActivation}
          {draft.animated && t.faceSelector.hintAnimated}
        </div>
      </div>

      {atlasManagerOpen && (
        <AtlasPicker
          selectedTileId={1792}
          onClose={() => setAtlasManagerOpen(false)}
        />
      )}

      {pickerFace >= 0 && (
        <AtlasPicker
          selectedTileId={selectedTexture(draft, pickerFace, orientation)}
          onSelect={applyTile}
          onClose={() => { setAll(false); setHighlightFace(-1); }}
        />
      )}
    </>
  );
}
