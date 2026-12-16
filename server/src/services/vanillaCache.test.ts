import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { BlockConfig } from 'starmade-decoder';
import { getCatalogue, mutateCatalogue } from './blockCatalog.js';

describe('persistent vanilla index', () => {
  const cwd = process.cwd();
  let dir: string;
  let game: string;
  let xml: string;
  const source = '<Config>\r\n<Group><Block type="A" name="Étoile"><Hitpoints unit="keep">100</Hitpoints><Extra> 001 </Extra></Block>' +
    '<Block type="2" name="Other"/></Group></Config>';
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'editor-index-'));
    process.chdir(dir);
    game = path.join(dir, 'game');
    fs.mkdirSync(path.join(game, 'data/config'), { recursive: true });
    xml = path.join(game, 'data/config/BlockConfig.xml');
    fs.writeFileSync(xml, source);
    fs.writeFileSync(path.join(game, 'data/config/BlockTypes.properties'), 'A=1');
  });
  afterEach(() => {
    vi.restoreAllMocks(); process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  async function restart() {
    vi.resetModules();
    return import('./blockCatalog.js');
  }
  it('restores projections on restart and decodes the original XML only for the edited block', async () => {
    const first = getCatalogue(game);
    const expected = [...first.rows.values()];
    const api = await restart();
    const parse = vi.spyOn(BlockConfig, 'fromXml');
    const next = api.getCatalogue(game);
    expect(next.revision).toBe(first.revision);
    expect([...next.rows.values()]).toEqual(expected);
    expect(parse).not.toHaveBeenCalled();
    const model = next.blocks.get(1);
    expect(next.blocks.get(1)).toBe(model);
    expect(parse).toHaveBeenCalledOnce();
    const changed = api.mutateCatalogue(game, next.revision, { kind: 'update', id: 1, patch: { hp: 123 } });
    expect(parse.mock.calls[0][0]).not.toContain('Other');
    expect(changed.rows.get(1)?.hp).toBe(123);
    const custom = path.join(game, 'customBlockConfig/BlockConfigImport.xml');
    expect(fs.readFileSync(custom, 'utf8')).toContain('<Hitpoints unit="keep">123</Hitpoints>');
    expect(fs.readFileSync(custom, 'utf8')).toContain(' 001 ');
    const again = (await restart()).getCatalogue(game);
    expect(again.rows.get(1)?.hp).toBe(123);
    expect(again.blocks.get(2)?.name).toBe('Other');
    expect(again.blocks.get(999)).toBeUndefined();
    expect(fs.readFileSync(xml, 'utf8')).toBe(source);
  });
  it('rejects a corrupt cache, changed mapping and malformed XML after restart', async () => {
    expect(getCatalogue(game).rows.size).toBe(2);
    fs.writeFileSync('.blockeditor-vanilla.cache', 'broken');
    expect((await restart()).getCatalogue(game).rows.size).toBe(2);
    fs.writeFileSync(path.join(game, 'data/config/BlockTypes.properties'), 'A=3');
    expect((await restart()).getCatalogue(game).rows.get(3)?.name).toBe('Étoile');
    fs.writeFileSync(xml, '<Config>');
    expect(() => getCatalogue(game)).toThrow(/Invalid/);
    const fresh = await restart();
    expect(() => fresh.getCatalogue(game)).toThrow(/Invalid/);
  });
  it.each([
    '<!DOCTYPE Config>' + source,
    '<Config><Item type="A" name="Étoile"/></Config>',
  ])('uses the full model for document-scoped or nonstandard definitions', text => {
    fs.writeFileSync(xml, text);
    expect(getCatalogue(game).blocks.get(1)?.name).toBe('Étoile');
    expect(fs.existsSync('.blockeditor-vanilla.cache')).toBe(false);
  });
  it('falls back to the full XML if an isolated definition differs or fails', async () => {
    getCatalogue(game);
    const fresh = await restart();
    const next = fresh.getCatalogue(game);
    const parse = vi.spyOn(BlockConfig, 'fromXml');
    parse.mockReturnValueOnce(BlockConfig.fromBlocks([]));
    expect(next.blocks.get(1)?.hp).toBe(100);
    expect(parse.mock.calls[1][0]).toBe(source);
    parse.mockImplementationOnce(() => { throw new Error('incomplete fragment'); });
    expect(next.blocks.get(2)?.name).toBe('Other');
  });
  it('persists complete batches, skips workers on a hit and retries an inconsistent source', async () => {
    const parallel = await import('./parallelBlocks.js');
    const { prepareEntries } = await import('./vanillaCache.js');
    const { startupCatalogue } = await import('./blockCatalog.js');
    const padded = source + ' '.repeat(1_000_000);
    const ids = new Map([['A', 1]]);
    const entries = await parallel.parallelEntries(source, ids, 2, async input => parallel.decodeBatch(input));
    const load = vi.spyOn(parallel, 'parallelEntries').mockResolvedValue(entries);
    fs.writeFileSync(xml, padded);
    const first = await startupCatalogue(game);
    expect(first.rows.get(1)?.hp).toBe(100);
    expect(fs.existsSync('.blockeditor-vanilla.cache')).toBe(true);
    await startupCatalogue(game);
    expect(load).toHaveBeenCalledOnce();
    load.mockResolvedValueOnce(undefined);
    expect(await prepareEntries(Buffer.from(padded), ids, 'miss')).toBeUndefined();
    fs.writeFileSync(xml, padded.replace('100', '110'));
    load.mockImplementationOnce(async () => { fs.writeFileSync(xml, source.replace('100', '230')); return entries; });
    expect((await startupCatalogue(game)).rows.get(1)?.hp).toBe(230);
  });
  it('keeps edits working with an unwritable cache', () => {
    fs.mkdirSync('.blockeditor-vanilla.cache');
    const first = getCatalogue(game);
    expect(mutateCatalogue(game, first.revision, { kind: 'update', id: 1, patch: { hp: 101 } }).rows.get(1)?.hp).toBe(101);
    expect(fs.readdirSync(dir).sort()).toEqual(['.blockeditor-vanilla.cache', 'game']);
  });
});
