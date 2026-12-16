/** @fileoverview Serial offscreen icon rendering. No image or definition writes. */
import { WebGLRenderer } from 'three';
import { zipSync } from 'fflate';
import { captureNativeIcon } from './captureIcon.js';
import { createNativePreview } from './nativePreview.js';
import { nativeLayers, toRenderBlock } from './renderBlock.js';
import { loadRenderAssets } from './renderAssets.js';
import { useConfigStore } from '../store/configStore.js';
import type { BlockDef } from '../store/blockStore.js';

/** Render active orientation zero one block at a time so GPU allocations stay bounded. */
export async function iconBatch(blocks: BlockDef[], signal: AbortSignal, progress:(count:number)=>void) {
  const renderer = new WebGLRenderer({antialias:true,alpha:true});
  const {atlasSize:size,texturePack:pack} = useConfigStore.getState();
  const files:Record<string,Uint8Array> = {};
  let count=0;
  let assets: Awaited<ReturnType<typeof loadRenderAssets>> | undefined;
  let key: string | undefined;
  try {
    for (const draft of blocks) {
      signal.throwIfAborted();
      const block = toRenderBlock(draft);
      const layers = nativeLayers(block,0,true);
      const next = layers.join(',');
      if (!assets || key !== next) {
        assets?.dispose();
        assets = undefined;
        assets = await loadRenderAssets({size,pack,signal,layers});
        key = next;
      }
      signal.throwIfAborted();
      const preview = await createNativePreview({block,orientation:0,active:true,highlightFace:-1,assets});
      try {
        const image = await captureNativeIcon(renderer,preview);
        files[draft.id+'.png'] = new Uint8Array(await image.arrayBuffer());
        progress(++count);
      } finally { preview.dispose(); }
    }
    signal.throwIfAborted();
    return zipSync(files,{level:0});
  } finally {assets?.dispose(); renderer.dispose();}
}
