/** @fileoverview Resolve missing Workshop links against named historical definitions, read-only. */
import fs from 'node:fs';
import { BlockCatalogue, BlockConfig } from 'starmade-decoder';
import { assetStamp, confinedPath } from '../assets/assetPaths.js';
import type { Catalogue } from './blockCatalog.js';
import { ranges } from './parallelBlocks.js';

const results = new WeakMap<Catalogue, { stamp: string; names: Record<number, string> }>();

/** Decode only referenced backup fragments. Never merge historical rows into writable definitions. */
export function retiredReferences(current: Catalogue) {
  const file = confinedPath(current.root, 'data/config/BACKUP/BlockConfig.xml');
  const stamp = assetStamp(file);
  const cached = results.get(current);
  if (cached?.stamp === stamp) return cached.names;
  const names: Record<number, string> = {};
  if (fs.existsSync(file)) {
    const missing = new Set<number>();
    for (const row of current.rows.values()) {
      for (const id of [...row.styleIds, ...row.slabIds, row.computerReference]) {
        if (id > 0 && !current.rows.has(id)) missing.add(id);
      }
    }
    if (!missing.size) return names;
    const xml = fs.readFileSync(file, 'utf8');
    if (xml.includes('<!DOCTYPE')) throw new Error('Historical XML requires standalone definitions');
    const fragments: string[] = [];
    for (const [type, [start, end]] of ranges(xml)) {
      const id = current.typeIds.get(type);
      if (id !== undefined && missing.has(id)) fragments.push(xml.slice(start, end));
    }
    const previous = BlockConfig.fromXml('<Config>' + fragments.join('') + '</Config>', new Map(current.typeIds));
    // Active vanilla and custom IDs have already been excluded by the current row index.
    const history = new BlockCatalogue(current.custom, previous, current.typeIds);
    for (const id of missing) {
      const match = history.resolveReference(id);
      if (match.status === 'retired') names[id] = match.name;
    }
  }
  results.set(current, { stamp, names });
  return names;
}
