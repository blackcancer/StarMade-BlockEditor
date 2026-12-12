/** @fileoverview Serial offscreen icon rendering. No image or definition writes. */
import { WebGLRenderer } from 'three';
import { zipSync } from 'fflate';
import { captureNativeIcon } from './captureIcon.js';
import { createNativePreview } from './nativePreview.js';
import { requiredLayers, toRenderBlock } from './renderBlock.js';
import { loadRenderAssets } from './renderAssets.js';
import { useConfigStore } from '../store/configStore.js';
import type { BlockDef } from '../store/blockStore.js';

/** Render active orientation zero one block at a time so GPU allocations stay bounded. */
export async function iconBatch(blocks: BlockDef[], signal: AbortSignal, progress:(count:number)=>void) {
  const renderer = new WebGLRenderer({antialias:true,alpha:true});
  const {atlasSize:size,texturePack:pack} = useConfigStore.getState();
  const files:Record<string,Uint8Array> = {};
  let count=0;
  try {
    for (const draft of blocks) {
      signal.throwIfAborted();
      const assets = await loadRenderAssets({size,pack,signal,layers:requiredLayers(draft,0,true)});
      try {
        const preview = await createNativePreview({block:toRenderBlock(draft),orientation:0,active:true,highlightFace:-1,assets});
        try {
          const image = await captureNativeIcon(renderer,preview);
          files[draft.id+'.png'] = new Uint8Array(await image.arrayBuffer());
          progress(++count);
        } finally { preview.dispose(); }
      } finally { assets.dispose(); }
    }
    signal.throwIfAborted();
    return zipSync(files,{level:0});
  } finally {renderer.dispose();}
}
