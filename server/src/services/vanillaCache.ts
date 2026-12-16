/** @fileoverview Disposable editor projections keyed by verified vanilla source bytes. */
import fs from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { BlockConfig, type BlockDefinition } from 'starmade-decoder';
import { ranges, parallelEntries } from './parallelBlocks.js';
import { toBlockDto } from './blockDto.js';
import type { BlockDef } from '../api/blocks.js';

const file = '.blockeditor-vanilla.cache';
// Bump for changes to Decoder, parser semantics, or the editor projection.
const schema = 'decoder-2.5.4/editor-1';
type Entry = [BlockDef, number, number];

function checksum(digest: string, data: Buffer): Buffer {
  return createHash('sha256').update(schema).update(digest).update(data).digest();
}

function read(digest: string): Entry[] | undefined {
  try {
    const bytes = fs.readFileSync(file);
    const data = bytes.subarray(32);
    if (checksum(digest, data).equals(bytes.subarray(0, 32))) return JSON.parse(data.toString());
  } catch { /* Missing or unreadable cache. */ }
}

function write(digest: string, entries: Entry[]): void {
  const temp = file + '.' + randomUUID();
  try {
    const data = Buffer.from(JSON.stringify(entries));
    fs.writeFileSync(temp, Buffer.concat([checksum(digest, data), data]), { flag: 'wx', mode: 0o600 });
    fs.renameSync(temp, file);
  } catch {
    // Read-only installations must still work.
    fs.rmSync(temp, { force: true });
  }
}

/** Prepare large first loads without delaying cache hits or changing the synchronous edit path. */
export async function prepareEntries(bytes: Buffer, typeIds: Map<string, number>, digest: string) {
  const restored = read(digest);
  if (restored || bytes.length < 1_000_000) return restored;
  const entries = await parallelEntries(bytes.toString(), typeIds);
  if (entries) write(digest, entries);
  return entries;
}

/** Load immutable display data and rehydrate editable models only from their original XML. */
export function vanillaIndex(bytes: Buffer, typeIds: Map<string, number>, digest: string, decode: (xml: string) => BlockConfig, restored = read(digest)) {
  let text: string | undefined;
  const source = () => text ??= bytes.toString();
  let models: BlockConfig | undefined;
  const rows = new Map<number, BlockDef>();
  // Reuse only verified immutable models within this source snapshot.
  const verified = new Map<number, BlockDefinition>();
  const offsets = new Map<number, [number, number]>();
  if (restored) {
    for (const [row, start, end] of restored) {
      rows.set(row.id, row);
      offsets.set(row.id, [start, end]);
    }
  } else {
    const xml = source();
    models = decode(xml);
    for (const block of models) rows.set(block.id, toBlockDto(block, false, ''));
    // Only cache standard standalone Block elements. DTDs can depend on document scope.
    if (!xml.includes('<!DOCTYPE')) {
      try {
        const positions = ranges(xml);
        const entries: Entry[] = [];
        for (const row of rows.values()) {
          const range = positions.get(row.xmlTypeName);
          if (!range || !xml.startsWith('<Block', range[0])) throw new Error('Unsupported catalogue layout');
          entries.push([row, ...range]);
        }
        write(digest, entries);
      } catch { /* An optional index cannot prevent loading a valid Decoder catalogue. */ }
    }
  }
  return { rows, getById(id: number) {
    if (!rows.has(id)) return undefined;
    const cached = verified.get(id);
    if (cached) return cached;
    const range = offsets.get(id);
    if (range) {
      const fragment = source().slice(...range);
      try {
        const model = BlockConfig.fromXml('<Config>' + fragment + '</Config>', typeIds).getById(id);
        if (model && JSON.stringify(toBlockDto(model, false, '')) === JSON.stringify(rows.get(id))) {
          verified.set(id, model);
          return model;
        }
      } catch { /* Reparse the complete document if a fragment cannot stand alone. */ }
    }
    models ??= decode(source());
    return models.getById(id);
  } };
}
