/** @fileoverview Decoder-backed catalogue snapshots and revision-checked custom-only persistence. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { BlockConfig, BlockDefinition } from 'starmade-decoder';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { atomicWriteFile, FileConflictError } from './atomicFile.js';
import { prepareEntries, vanillaIndex } from './vanillaCache.js';
import type { BlockDef } from '../api/blocks.js';
import { duplicateDefinition, toBlockDto, updateDefinition } from './blockDto.js';

/** Expected API failure with a status safe to expose to the local editor. */
export class CatalogueError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/** One coherent catalogue read, retaining Decoder instances and custom provenance. */
export interface Catalogue {
  readonly root: string;
  readonly revision: string;
  readonly vanilla: ReturnType<typeof vanillaIndex>;
  readonly custom: BlockConfig;
  readonly rows: ReadonlyMap<number, BlockDef>;
  readonly blocks: Pick<ReadonlyMap<number, BlockDefinition>, 'has' | 'get' | 'size' | 'keys'>;
  readonly typeIds: ReadonlyMap<string, number>;
  readonly changes?: { since: string; ids: number[] };
  readonly customRevision: string | null;
}

/** A mutation applies against the whole source catalogue revision. */
export type CatalogueMutation = { kind: 'create'; patch: unknown; source?: number }
  | { kind: 'batch'; rows: unknown }
  | { kind: 'update'; id: number; patch: unknown } | { kind: 'delete'; id: number };

// Retain only the last installation. The vanilla model is immutable and independent
// of custom edits. Keep source bytes to recheck both inputs on every write.
let base: { root: string; xml: Buffer; properties: Buffer; digest: string;
  vanilla: ReturnType<typeof vanillaIndex>; typeIds: Map<string, number> } | undefined;
let cached: Catalogue | undefined;
let lastStamp = '';

function stamp(file: string): string {
  const stat = fs.statSync(file, { bigint: true, throwIfNoEntry: false });
  return stat ? [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':') : '-';
}
const parser = new XMLParser({ ignoreAttributes: false, isArray: name => name === 'Block' });

/** Reads optional custom XML without suppressing permission or IO errors. */
function optionalXml(file: string): string | null {
  try { return fs.readFileSync(file, 'utf8'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
}

/** Rejects malformed sources before any destructive normalization can occur. */
function parseCatalogue(xml: string, typeIds: Map<string, number>, strictCustom: boolean): BlockConfig {
  if (XMLValidator.validate(xml) !== true) throw new Error('Invalid BlockConfig XML; no file was changed.');
  if (strictCustom) {
    const ids = new Set<number>();
    const inspect = (node: unknown, isBlock: boolean): void => {
      if (Array.isArray(node)) { node.forEach(child => inspect(child, isBlock)); return; }
      if (isBlock && (typeof node !== 'object' || node === null)) throw new Error('Custom block identity is missing; no file was changed.');
      if (node === null || typeof node !== 'object') return;
      const value = node as Record<string, unknown>;
      if (isBlock) {
        if (value['@_type'] === undefined || value['@_name'] === undefined) throw new Error('Custom block identity is missing; no file was changed.');
        const type = String(value['@_type']);
        const id = /^\d+$/.test(type) ? Number(type) : typeIds.get(type);
        if (id === undefined || id < 1 || id > 4094 || ids.has(id)) throw new Error('Custom block identity is unresolved, duplicated or out of range; no file was changed.');
        ids.add(id); return;
      }
      Object.entries(value).forEach(([key, child]) => inspect(child, key === 'Block'));
    };
    inspect(parser.parse(xml), false);
  }
  return BlockConfig.fromXml(xml, typeIds);
}

function baseDigest(root: string, xml: Buffer, properties: Buffer) {
  return createHash('sha256').update(JSON.stringify([root, xml.length, properties.length]))
    .update(xml).update(properties).digest('hex');
}

type Prepared = { digest: string; entries: Awaited<ReturnType<typeof prepareEntries>> };

/** Read the source again after asynchronous preparation so concurrent changes take precedence. */
export async function startupCatalogue(selectedRoot: string) {
  const root = fs.realpathSync(selectedRoot);
  const xml = fs.readFileSync(path.join(root, 'data/config/BlockConfig.xml'));
  const properties = fs.readFileSync(path.join(root, 'data/config/BlockTypes.properties'));
  const digest = baseDigest(root, xml, properties);
  const entries = await prepareEntries(xml, BlockConfig._parseBlockTypes(properties.toString()), digest);
  return getCatalogue(root, false, { digest, entries });
}

/** Reuse unchanged snapshots for reads. Writes always recheck the full source bytes. */
export function getCatalogue(selectedRoot: string, verifyBytes = false, prepared?: Prepared): Catalogue {
  const root = fs.realpathSync(selectedRoot);
  const vanillaPath = path.join(root, 'data/config/BlockConfig.xml');
  const mappingPath = path.join(root, 'data/config/BlockTypes.properties');
  const customPath = path.join(root, 'customBlockConfig/BlockConfigImport.xml');
  const fingerprint = [vanillaPath, mappingPath, customPath].map(stamp).join('|');
  if (!verifyBytes && cached?.root === root && fingerprint === lastStamp) return cached;

  const xml = fs.readFileSync(vanillaPath);
  const properties = fs.readFileSync(mappingPath);
  const customXml = optionalXml(customPath);
  if (!base || base.root !== root || !xml.equals(base.xml) || !properties.equals(base.properties)) {
    const typeIds = BlockConfig._parseBlockTypes(properties.toString());
    const digest = baseDigest(root, xml, properties);
    const vanilla = vanillaIndex(xml, typeIds, digest, source => parseCatalogue(source, typeIds, false),
      prepared?.digest === digest ? prepared.entries : undefined);
    base = { root, xml, properties, digest, vanilla, typeIds };
  }
  const { vanilla, typeIds, digest } = base;
  const customRevision = customXml === null ? null : createHash('sha256').update(customXml).digest('hex');
  const revision = createHash('sha256').update(digest).update(customRevision ?? '-').digest('hex');
  if (cached?.revision === revision) {
    lastStamp = fingerprint;
    return cached;
  }
  const custom = customXml === null ? BlockConfig.fromBlocks([]) : parseCatalogue(customXml, typeIds, true);
  const rows = new Map(vanilla.rows);
  for (const block of custom) rows.set(block.id, toBlockDto(block, true, ''));
  const blocks = {
    size: rows.size,
    keys: () => rows.keys(),
    has: (id: number) => rows.has(id),
    get: (id: number) => custom.getById(id) ?? vanilla.getById(id),
  };
  // The same immutable base guarantees that only old or new custom IDs can differ.
  // Keep the IDs alone so previous snapshots can be collected immediately.
  const changes = cached?.vanilla === vanilla ? {
    since: '"' + cached.revision + '"',
    ids: [...new Set([...cached.custom, ...custom].map(block => block.id))],
  } : undefined;
  cached = { root, revision, vanilla, custom, rows, blocks, typeIds, customRevision, changes };
  lastStamp = fingerprint;
  return cached;
}

/** Verifies that a custom write remains within the selected, resolved installation. */
function writableCustomPath(root: string): string {
  const directory = path.join(root, 'customBlockConfig');
  fs.mkdirSync(directory, { recursive: true });
  if (fs.realpathSync(directory) !== directory) throw new CatalogueError(400, 'Custom block directory points outside its expected installation location.');
  const target = path.join(directory, 'BlockConfigImport.xml');
  if (fs.lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) throw new CatalogueError(400, 'Custom block file is a symbolic link.');
  return target;
}

const prefix = 'BlockConfigImport.xml.backup-';

/** Only offer regular files created by the atomic writer in the selected directory. */
export function listBackups(root: string) {
  const dir = path.join(fs.realpathSync(root), 'customBlockConfig');
  if (!fs.existsSync(dir) || fs.realpathSync(dir) !== dir) return [];
  return fs.readdirSync(dir, {withFileTypes:true})
    .filter(entry => entry.isFile() && entry.name.startsWith(prefix) && /^[a-f0-9-]{36}$/.test(entry.name.slice(prefix.length)))
    .map(entry => {
      const {size, mtimeMs} = fs.statSync(path.join(dir, entry.name));
      return {id: entry.name.slice(prefix.length), size, mtimeMs};
    }).sort((a,b) => b.mtimeMs - a.mtimeMs);
}

/** Restore an entire valid custom document while retaining a backup of the current file. */
export function restoreBackup(root: string, id: string, expected: string) {
  const current = getCatalogue(root, true);
  if (current.revision !== expected) throw new FileConflictError();
  if (!listBackups(root).some(item => item.id === id)) throw new CatalogueError(404, 'Block not found.');
  const target = writableCustomPath(current.root);
  const bytes = fs.readFileSync(target + '.backup-' + id);
  parseCatalogue(bytes.toString(), new Map(current.typeIds), true);
  atomicWriteFile(target, bytes, {expectedRevision:current.customRevision});
}

/** Resolves a custom identity without writing or modifying the vanilla type map. */
function persistedIdentity(block: BlockDefinition, mapping: ReadonlyMap<string, number>): BlockDefinition {
  if (/^\d+$/.test(block.xmlTypeName)) {
    if (Number(block.xmlTypeName) !== block.id) throw new TypeError('Numeric XML identity must match the block ID');
    return block;
  }
  if (mapping.get(block.xmlTypeName) === block.id) return block;
  if (block.xmlTypeName === `CUSTOM_BLOCK_${block.id}`) return block.with({ xmlTypeName: String(block.id) });
  throw new TypeError('A symbolic block type needs an existing matching BlockTypes.properties mapping');
}

/** Preview or apply imported identities against the active installation without changing its type map. */
export function mergeProject(root:string, expected:string, input: {xml?:unknown; mode?:unknown; apply?:unknown}) {
  const {xml,mode,apply}=input;
  if (typeof xml!=='string' || /<!DOCTYPE/i.test(xml) || typeof mode!=='string' || !['keep','replace','copy'].includes(mode))
    throw new TypeError('Invalid project');
  const current=getCatalogue(root,true);
  if(current.revision!==expected) throw new FileConflictError();
  let incoming:BlockDefinition[];
  try { incoming=[...parseCatalogue(xml,new Map(current.typeIds),true)]; }
  catch { throw new TypeError('Invalid project XML'); }
  if(!incoming.length) throw new TypeError('Empty project');
  const reserved=new Set([...current.rows.keys(),...incoming.map(b=>b.id),...current.typeIds.values()]);
  let next=1000;
  const remap=new Map<number,number>();
  const rows=incoming.map(b=>{
    const conflict=current.blocks.has(b.id);
    let target:number|null=b.id;
    if(conflict && mode==='keep') target=null;
    if(conflict && mode==='copy'){
      while(reserved.has(next)) next++;
      if(next>4094) throw new CatalogueError(409,'No free custom block ID remains.');
      target=next++;
      remap.set(b.id,target);
    }
    return {id:b.id,name:b.name,conflict,target};
  });
  const resolve=(id:number)=>remap.get(id) ?? id;
  const custom=new Map([...current.custom].map(b=>[b.id,b]));
  for(const [index,b] of incoming.entries()){
    const target=rows[index].target;
    if(target===null) continue;
    const source=target===b.id ? b : duplicateDefinition(b,target);
    const dto=toBlockDto(source,true,'');
    const updated=updateDefinition(source,{
      name:b.name,styleIds:dto.styleIds.map(resolve),slabIds:dto.slabIds.map(resolve),
      computerReference:resolve(dto.computerReference),
    });
    custom.set(target,persistedIdentity(updated,current.typeIds));
  }
  const changed=rows.some(row=>row.target!==null);
  const result=apply===true && changed ? commitCustom(current,custom) : current;
  return {rows,revision:result.revision};
}

/** Applies a mutation to custom definitions and commits only after precondition checks. */
export function mutateCatalogue(root: string, expectedRevision: string, mutation: CatalogueMutation): Catalogue {
  const current = getCatalogue(root, true);
  if (current.revision !== expectedRevision) throw new FileConflictError();
  const custom = new Map([...current.custom].map(block => [block.id, block]));
  if (mutation.kind === 'batch') {
    if (!Array.isArray(mutation.rows) || !mutation.rows.length) throw new TypeError('Invalid batch');
    const seen = new Set<number>();
    for (const patch of mutation.rows) {
      if (!Number.isInteger(patch?.id) || seen.has(patch.id)) throw new TypeError('Invalid block ID');
      const original = current.blocks.get(patch.id);
      if (!original) throw new CatalogueError(404, 'Block not found.');
      seen.add(patch.id);
      custom.set(patch.id, persistedIdentity(updateDefinition(original,patch), current.typeIds));
    }
  } else if (mutation.kind === 'delete') {
    if (!current.blocks.has(mutation.id)) throw new CatalogueError(404, 'Block not found.');
    if (!custom.has(mutation.id)) throw new CatalogueError(403, 'Cannot delete a vanilla block.');
    custom.delete(mutation.id);
  } else {
    let original: BlockDefinition;
    if (mutation.kind === 'create') {
      let id = 1000;
      while (id <= 4094 && current.blocks.has(id)) id++;
      if (id > 4094) throw new CatalogueError(409, 'No free custom block ID remains.');
      if (mutation.source !== undefined) {
        const source = current.blocks.get(mutation.source);
        if (!source) throw new CatalogueError(404, 'Block not found.');
        original = duplicateDefinition(source, id);
      } else original = BlockDefinition.create({ id, name: 'New Custom Block', inShop: false, armor: 0.1 });
    } else {
      const existing = current.blocks.get(mutation.id);
      if (!existing) throw new CatalogueError(404, 'Block not found.');
      original = existing;
    }
    const updated = persistedIdentity(updateDefinition(original, mutation.patch), current.typeIds);
    custom.set(updated.id, updated);
  }
  return commitCustom(current,custom);
}

function commitCustom(current:Catalogue,custom:Map<number,BlockDefinition>){
  const {root,revision:expectedRevision}=current;
  const xml = BlockConfig.fromBlocks([...custom.values()].sort((left, right) => left.id - right.id)).toXml();
  if (getCatalogue(root, true).revision !== expectedRevision) throw new FileConflictError();
  const target = writableCustomPath(current.root);
  atomicWriteFile(target, xml, { expectedRevision: current.customRevision });
  return getCatalogue(root);
}
