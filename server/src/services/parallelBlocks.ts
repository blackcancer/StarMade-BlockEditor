/** @fileoverview Bounded independent Decoder jobs for validated vanilla catalogues. */
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { BlockConfig } from 'starmade-decoder';
import { toBlockDto } from './blockDto.js';
import type { BlockDef } from '../api/blocks.js';

/** Collect original character offsets without rebuilding XML from normalized fields. */
export function ranges(xml: string): Map<string, [number, number]> {
  const parser = new XMLParser({ captureMetaData: true, ignoreAttributes: false, stopNodes: ['*.Block'] });
  const symbol = XMLParser.getMetaDataSymbol() as symbol;
  const result = new Map<string, [number, number]>();
  function visit(value: unknown): void {
    if (!value || typeof value !== 'object') return;
    const node = value as Record<string, unknown>;
    if (typeof node['@_type'] === 'string' && typeof node['@_name'] === 'string') {
      const { startIndex, endIndex } = Reflect.get(node, symbol);
      if (result.has(node['@_type'])) throw new Error('Duplicate type');
      result.set(node['@_type'], [startIndex, endIndex]);
      return;
    }
    Object.values(node).forEach(visit);
  }
  visit(parser.parse(xml));
  return result;
}

type Batch = { xml: string; typeIds: Map<string, number> };
type Entry = [BlockDef, number, number];

/** Project a batch through the same public SDK and adapter as the serial loader. */
export function decodeBatch({ xml, typeIds }: Batch): BlockDef[] {
  return Array.from(BlockConfig.fromXml(xml, typeIds), block => toBlockDto(block, false, ''));
}

function runWorker(input: Batch): Promise<BlockDef[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./blockWorker.js', import.meta.url), { workerData: input });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => reject(new Error('Worker exited before returning its blocks')));
  });
}

/** Only split independent, uniquely identified standard blocks. Otherwise defer to full decoding. */
export async function parallelEntries(xml: string, typeIds: Map<string, number>,
  cores = availableParallelism(), run = runWorker): Promise<Entry[] | undefined> {
  if (cores < 2 || xml.includes('<!DOCTYPE') || XMLValidator.validate(xml) !== true) return;
  try {
    const positions = ranges(xml);
    const spans = [...positions.values()].sort((a, b) => a[0] - b[0]);
    const count = Math.min(cores, 4, spans.length);
    if (count < 2 || spans.some(([start]) => !xml.startsWith('<Block', start))) return;
    const batches = await Promise.all(Array.from({ length: count }, (_, i) => {
      const group = spans.slice(i * spans.length / count, (i + 1) * spans.length / count);
      const body = group.map(([start, end]) => xml.slice(start, end)).join('');
      return run({ xml: '<Config>' + body + '</Config>', typeIds });
    }));
    const rows = batches.flat();
    if (rows.length !== spans.length || new Set(rows.map(row => row.id)).size !== rows.length) return;
    return rows.map(row => [row, ...positions.get(row.xmlTypeName)!]);
  } catch { return undefined; }
}
