import { describe, expect, it, vi } from 'vitest';
import { BlockConfig } from 'starmade-decoder';
import { toBlockDto } from './blockDto.js';
import { decodeBatch, parallelEntries } from './parallelBlocks.js';

const xml = '<Config><Armor><Block type="A" name="Étoile"><Unknown> 001 </Unknown></Block></Armor>\r\n' +
  '<Doors><Block type="2" name="Door"/></Doors></Config>';
const ids = new Map([['A', 1]]);
const batch = async (input: Parameters<typeof decodeBatch>[0]) => decodeBatch(input);

describe('parallel vanilla startup', () => {
  it('keeps exact offsets and order even if batches finish in reverse', async () => {
    const run = vi.fn(async (input: Parameters<typeof decodeBatch>[0]) => {
      if (input.xml.includes('Étoile')) await new Promise(resolve => setTimeout(resolve, 5));
      return batch(input);
    });
    const entries = await parallelEntries(xml, ids, 2, run);
    expect(run).toHaveBeenCalledTimes(2);
    expect(entries?.map(([row]) => row)).toEqual([...BlockConfig.fromXml(xml, ids)].map(b => toBlockDto(b, false, '')));
    expect(entries?.map(([, start, end]) => xml.slice(start, end))).toEqual([
      '<Block type="A" name="Étoile"><Unknown> 001 </Unknown></Block>', '<Block type="2" name="Door"/>',
    ]);
  });
  it.each([xml.replace('type="2"', 'type="A"'), xml.replace('type="2"', 'type="1"'),
    xml.replace('type="2"', 'type="UNKNOWN"'), xml.replace('<Block type="2"', '<Item type="2"'),
    '<!DOCTYPE Config>' + xml, '<Config>', '<Config/>'])('falls back for ambiguous inputs: %s', async text => {
    expect(await parallelEntries(text, ids, 2, batch)).toBeUndefined();
  });
  it('falls back on worker failures and single CPU hosts', async () => {
    expect(await parallelEntries(xml, ids, 2, async () => { throw Error('worker failed'); })).toBeUndefined();
    expect(await parallelEntries(xml, ids, 1, batch)).toBeUndefined();
  });
});

describe('worker boundary', () => {
  it('sends the decoded rows to the parent from the worker entry point', async () => {
    const postMessage = vi.fn();
    vi.doMock('node:worker_threads', () => ({ parentPort: { postMessage }, workerData: { xml, typeIds: ids } }));
    try {
      await import('./blockWorker.js');
      expect(postMessage).toHaveBeenCalledWith(decodeBatch({ xml, typeIds: ids }));
    } finally { vi.doUnmock('node:worker_threads'); }
  });
  it('abandons incomplete batches on an early exit and handles successful workers', async () => {
    const { EventEmitter } = await import('node:events');
    let quit = true;
    class FakeWorker extends EventEmitter {
      constructor(url: URL, { workerData }: { workerData: Parameters<typeof decodeBatch>[0] }) {
        super();
        expect(url.pathname).toMatch(/blockWorker\.js$/);
        queueMicrotask(() => {
          if (!quit) this.emit('message', decodeBatch(workerData));
          this.emit('exit', 0);
        });
      }
    }
    vi.resetModules();
    vi.doMock('node:worker_threads', () => ({ Worker: FakeWorker }));
    vi.doMock('node:os', () => ({ availableParallelism: () => 2 }));
    try {
      const { parallelEntries: load } = await import('./parallelBlocks.js');
      expect(await load(xml, ids)).toBeUndefined();
      quit = false;
      expect((await load(xml, ids))?.map(([row]) => row.id)).toEqual([1, 2]);
    } finally {
      vi.doUnmock('node:worker_threads');
      vi.doUnmock('node:os');
      vi.resetModules();
    }
  });
});
