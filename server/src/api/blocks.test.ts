import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import * as catalog from '../services/blockCatalog.js';
import { blocksRouter, collectExtraProperties, parseEffectArmor, serializeEffectArmor, warmBlockCache, getBlockIconIds } from './blocks.js';

describe('block API XML helpers', () => {
  it('parses effect armor records defensively', () => {
    expect(parseEffectArmor({ EM: '1.5', HEAT: 2, BAD: 'nan', INF: 'Infinity' })).toEqual({ EM: 1.5, HEAT: 2 });
    expect(parseEffectArmor(null)).toEqual({});
    expect(parseEffectArmor('bad')).toEqual({});
  });

  it('serializes effect armor only when values are finite and present', () => {
    expect(serializeEffectArmor({ EM: 1, HEAT: Number.NaN, KIN: Infinity })).toEqual({ EM: 1 });
    expect(serializeEffectArmor({})).toBeUndefined();
    expect(serializeEffectArmor({ BAD: Number.NaN })).toBeUndefined();
  });

  it('collects only non-core XML properties into the extra bag', () => {
    const extra = collectExtraProperties({
      '@_type': 'HULL',
      '@_icon': '1',
      IndividualSides: '6',
      Description: 'Core field',
      CustomFoo: 'bar',
      Nested: { A: 1 },
    });
    expect(extra).toEqual({ CustomFoo: 'bar', Nested: { A: 1 } });
  });
});

describe('blocks API routes', () => {
  const originalCwd = process.cwd();
  let tmp: string;
  let game: string;
  let app: express.Express;

  it('previews merges, resolves IDs, migrates references and rejects unsafe project documents', async()=>{
    const initial=await revision();
    const xml='<Config><Block name="New" type="1000" icon="1" textureId="6"><CustomFoo keep="ok">001</CustomFoo><BlockComputerReference>1001</BlockComputerReference></Block><Block name="Second" type="1001" icon="2" textureId="2"><StyleIds>1000</StyleIds></Block></Config>';
    const send=(data:object,tag=initial)=>request(app).post('/blocks/project').set('If-Match',tag).send(data);
    for(const bad of [{},{xml:'<!DOCTYPE a><Config/>'},{xml:'<Config/>'},{xml,mode:'bad'}]) await send({mode:'keep',...bad}).expect(400);
    await send({xml:'<Config>',mode:'keep'}).expect(400);
    await send({xml,mode:[]}).expect(400);
    const plan=await send({xml,mode:'keep'}).expect(200);
    expect(plan.body.rows[0]).toMatchObject({name:'New',id:1000,target:1000,conflict:false});
    expect(await revision()).toBe(initial);
    const commit=await send({xml,mode:'keep',apply:true}).expect(200);
    const tag=commit.headers.etag;
    await send({xml,mode:'keep'}).expect(409);
    expect((await send({xml,mode:'keep',apply:true},tag)).body.rows[0].target).toBeNull();
    expect(await revision()).toBe(tag);
    expect((await send({xml,mode:'replace'},tag)).body.rows[0].target).toBe(1000);
    const copy=await send({xml,mode:'copy',apply:true},tag).expect(200);
    expect(copy.body.rows[1].target).toBe(1003);
    const get=async(id:number)=>(await request(app).get('/blocks/'+id)).body;
    expect((await get(1002)).computerReference).toBe(1003);
    expect((await get(1003)).styleIds).toEqual([1002]);
    const exported=await request(app).get('/blocks/project').expect(200);
    expect(exported.body.xml).toContain('keep="ok"');
    expect(exported.body.revision).toBe(copy.headers.etag);
    expect(exported.body.atlases).toEqual([]);
    const dir=path.join(game,'customBlockTextures/64');
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'custom.png'),'image');
    expect((await request(app).get('/blocks/project')).body.atlases).toEqual(['64/custom.png']);
    expect((await request(app).get('/blocks/project/64/custom.png').expect(200)).body.toString()).toBe('image');
    await request(app).get('/blocks/project/0/invalid').expect(404);
    vi.spyOn(catalog,'getCatalogue').mockImplementationOnce(()=>{throw Error()});
    await request(app).get('/blocks/project').expect(500);
  });
  it('validates a batch before committing all rows under one revision', async()=>{
    const initial=await revision();
    const batch=(data:unknown)=>request(app).post('/blocks/batch').set('If-Match',initial).send(data as object);
    await batch({}).expect(400);
    await batch([]).expect(400);
    await batch([null]).expect(400);
    await batch([{id:1},{id:1}]).expect(400);
    await batch([{id:555}]).expect(404);
    await batch([{id:1,hp:70},{id:2,hp:-1}]).expect(400);
    expect(await revision()).toBe(initial);
    const rows=[{id:1,hp:70},{id:2,hp:80}];
    await batch(rows).expect(200);
    expect((await request(app).get('/blocks')).body.map((row:{hp:number})=>row.hp)).toEqual([70,80]);
    await batch(rows).expect(409);
  });
  it('compares vanilla definitions and restores only verified local XML backups', async () => {
    const tag = await revision();
    const list = () => request(app).get('/blocks/backups');
    expect((await list()).body).toEqual([]);
    const put = (t: string, hp: number) => request(app).put('/blocks/1').set('If-Match', t).send({hp});
    const a = await put(tag, 20);
    const b = await put(a.headers.etag, 40);
    expect((await request(app).get('/blocks/1/vanilla')).body.hp).toBe(100);
    expect((await request(app).get('/blocks/3000/vanilla')).body).toBeNull();
    const [backup] = (await list()).body;
    const restore = (id: string, t = b.headers.etag) => request(app).post('/blocks/backups/' + id).set('If-Match', t).send({});
    await restore('bad').expect(404);
    await restore(backup.id, tag).expect(409);
    await restore(backup.id).expect(200);
    expect((await request(app).get('/blocks/1')).body.hp).toBe(20);
    expect((await list()).body).toHaveLength(2);
    await request(app).get('/blocks/bad/vanilla').expect(400);
    vi.spyOn(catalog,'listBackups').mockImplementationOnce(()=>{throw Error()});
    await list().expect(500);
  });

  it('duplicates persisted XML under an independent ID and guards stale or absent sources', async () => {
    const tag = await revision();
    const copy = (id: number, version: string) => request(app).post('/blocks/' + id + '/duplicate').set('If-Match', version).send({});
    await copy(999, tag).expect(404);
    const first = await copy(1, tag).expect(201);
    expect(first.body).toMatchObject({ id: 1000, xmlTypeName: '1000', name: 'HULL -- Basic Hull (1000)', icon: 5, hp: 100, isCustom: true, extraProperties: { CustomFoo: 'bar' } });
    await copy(1, tag).expect(409);
    expect((await copy(1000, first.headers.etag).expect(201)).body).toMatchObject({id: 1001, hp: 100});
    expect((await request(app).get('/blocks/1')).body.isCustom).toBe(false);
  });

  it('returns only affected rows for the previous revision and falls back after other changes', async () => {
    const initial = await revision();
    const since = (tag: string) => request(app).get('/blocks').query({ since: tag });
    const edit = await request(app).put('/blocks/1').set('If-Match', initial).send({ hp: 123 }).expect(200);
    const delta = await since(initial).expect(200);
    expect(delta.body).toEqual({ since: initial, rows: [edit.body], removed: [] });
    const created = await request(app).post('/blocks').set('If-Match', edit.headers.etag).send({}).expect(201);
    expect((await since(initial)).body).toHaveLength(3);
    const removed = await request(app).delete('/blocks/' + created.body.id).set('If-Match', created.headers.etag).expect(200);
    expect((await since(created.headers.etag)).body.removed).toEqual([created.body.id]);
    await request(app).delete('/blocks/1').set('If-Match', removed.headers.etag).expect(200);
    expect((await since(removed.headers.etag)).body.rows).toMatchObject([{ id: 1, hp: 100, isCustom: false }]);
    fs.appendFileSync(path.join(game, 'data/config/BlockTypes.properties'), 'EXTRA=3\n');
    expect((await since(initial)).body).toHaveLength(2);
  });

  it('serves the same list with cached gzip and identity encodings', async () => {
    const raw = await request(app).get('/blocks').set('Accept-Encoding', 'identity').expect(200);
    for (let i = 0; i < 2; i++) {
      const gzip = await request(app).get('/blocks').set('Accept-Encoding', 'gzip').expect('Content-Encoding', 'gzip');
      expect(gzip.body).toEqual(raw.body);
      expect(gzip.headers.vary).toContain('Accept-Encoding');
    }
  });

  it('revalidates cached lists and refreshes all row revisions after an edit', async () => {
    const tag = await revision();
    await request(app).get('/blocks').set('If-None-Match', tag).expect(304);
    await request(app).put('/blocks/1').set('If-Match', tag).send({ hp: 123 }).expect(200);
    const result = await request(app).get('/blocks').set('If-None-Match', tag).expect(200);
    expect(result.body.find((row: {id:number}) => row.id === 1).hp).toBe(123);
    for (const row of result.body) expect('"'+row.revision+'"').toBe(result.headers.etag);
  });

  async function revision(): Promise<string> { return (await request(app).get('/blocks').expect(200)).headers.etag; }

  function writeFixtureFiles(): void {
    game = path.join(tmp, 'StarMade');
    const configDir = path.join(game, 'data', 'config');
    fs.mkdirSync(configDir, { recursive: true });
    fs.writeFileSync(path.join(tmp, 'SMToolConfig.json'), JSON.stringify({ starmadeDir: game }), 'utf8');
    fs.writeFileSync(path.join(configDir, 'BlockTypes.properties'), 'HULL=1\nDOOR=2\nINVALID=not-a-number\n# comment\n', 'utf8');
    fs.writeFileSync(path.join(configDir, 'BlockConfig.xml'), `<?xml version="1.0"?>
<Config>
  <Element>
    <General>
      <Basic>
        <Block type="HULL" name="HULL -- Basic Hull" icon="5" textureId="1, 2, bad, 4">
          <Hitpoints>100</Hitpoints>
          <Mass>2.5</Mass>
          <Volume>3.5</Volume>
          <Price>50</Price>
          <Description>Hull desc</Description>
          <ArmorValue>0.25</ArmorValue>
          <Placable>false</Placable>
          <InShop>true</InShop>
          <Orientation>true</Orientation>
          <CanActivate>true</CanActivate>
          <Deprecated>false</Deprecated>
          <BlockStyle>1</BlockStyle>
          <Slab>2</Slab>
          <SlabIds>2, 3, nope</SlabIds>
          <StyleIds>4, 5</StyleIds>
          <EffectArmor><Heat>0.5</Heat><EM>1.5</EM></EffectArmor>
          <BlockComputerReference>2</BlockComputerReference>
          <LightSource>true</LightSource>
          <LightSourceColor>0.1,0.2,0.3</LightSourceColor>
          <Transparency>true</Transparency>
          <Door>false</Door>
          <LogicBlock>true</LogicBlock>
          <IndividualSides>6</IndividualSides>
          <SideTexturesPointToOrientation>true</SideTexturesPointToOrientation>
          <HasActivationTexture>true</HasActivationTexture>
          <ExtendedTexture4x4>true</ExtendedTexture4x4>
          <OnlyDrawnInBuildMode>true</OnlyDrawnInBuildMode>
          <LodShapeFromFar>7</LodShapeFromFar>
          <Animated>true</Animated>
          <CustomFoo>bar</CustomFoo>
        </Block>
        <Block type="DOOR" name="DOOR -- Door" icon="6" textureId="6"><Hitpoints>25</Hitpoints></Block>
        <Block type="UNKNOWN" name="Unknown" icon="0" textureId="0"><Hitpoints>1</Hitpoints></Block>
      </Basic>
    </General>
  </Element>
</Config>`, 'utf8');
  }

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-blocks-'));
    process.chdir(tmp);
    writeFixtureFiles();
    app = express();
    app.use(express.json());
    app.use('/blocks', blocksRouter);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('skips the backup entirely when all referenced IDs exist',async()=>{
    const dir=path.join(game,'data/config/BACKUP');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,'BlockConfig.xml'),'<!DOCTYPE Config><Config/>');
    const config=path.join(game,'data/config/BlockConfig.xml');
    fs.writeFileSync(config,fs.readFileSync(config,'utf8').replace('2, 3, nope','2').replace('4, 5</StyleIds>','2</StyleIds>'));
    await request(app).get('/blocks/retired').expect(200,{});
  });

  it('labels only missing historical links and never adds them to editable blocks',async()=>{
    const dir=path.join(game,'data/config/BACKUP');
    const history=path.join(dir,'BlockConfig.xml');
    const read=()=>request(app).get('/blocks/retired');
    expect((await read().expect(200)).body).toEqual({});
    fs.mkdirSync(dir);
    fs.appendFileSync(path.join(game,'data/config/BlockTypes.properties'),'OLD=3\nOTHER=25\n');
    fs.writeFileSync(history,'<Config><Block type="OLD" name="Old slab"/><Block type="DOOR" name="Old door"/><Block type="4" name="Unmapped"/><Block type="OTHER" name="Unused"/></Config>');
    const tag=await revision();
    for(let i=0;i<2;i++) expect((await read().expect(200)).body).toEqual({'3':'Old slab'});
    await request(app).get('/blocks/3').expect(404);
    expect(await revision()).toBe(tag);
    fs.writeFileSync(history,'<Config><Block type="OLD" name="Renamed slab"/></Config>');
    expect((await read()).body).toEqual({'3':'Renamed slab'});
    fs.writeFileSync(history,'<!DOCTYPE Config><Config/>');
    await read().expect(500);
    fs.unlinkSync(history);
    fs.symlinkSync(path.join(tmp,'SMToolConfig.json'),history);
    await read().expect(500);
  });

  it('loads and parses vanilla blocks, type ids, booleans, lists and extra properties', async () => {
    await request(app)
      .get('/blocks')
      .expect(200)
      .expect(res => {
        expect(res.body).toHaveLength(2);
        expect(res.body[0]).toMatchObject({
          id: 1,
          name: 'HULL -- Basic Hull',
          icon: 5,
          textureId: [1, 2, 4],
          xmlTypeName: 'HULL',
          hp: 100,
          mass: 2.5,
          volume: 3.5,
          price: 50,
          description: 'Hull desc',
          armor: 0.25,
          isPlacable: false,
          inShop: true,
          hasOrientation: true,
          canActivate: true,
          blockStyle: 1,
          slab: 2,
          slabIds: [2, 3],
          styleIds: [4, 5],
          effectArmor: { Heat: 0.5, EM: 1.5 },
          computerReference: 2,
          lightSource: true,
          lightSourceColor: [0.1, 0.2, 0.3, 1],
          transparency: true,
          logicBlock: true,
          individualSides: 6,
          sideTexturesPointToOrientation: true,
          hasActivationTexture: true,
          extendedTexture4x4: true,
          onlyDrawnInBuildMode: true,
          lodShapeFromFar: 7,
          animated: true,
          extraProperties: { CustomFoo: 'bar' },
          isCustom: false,
        });
      });

    await request(app).get('/blocks/1').expect(200).expect(res => expect(res.body.id).toBe(1));
    await request(app).get('/blocks/999').expect(404);
  });

  it('creates, updates, serializes and reloads custom blocks', async () => {
    await request(app)
      .put('/blocks/1').set('If-Match', await revision())
      .send({ name: 'Custom Hull', textureId: [9, 8, 7], slab: 3, effectArmor: { Kinetic: 2 }, lightSourceColor: [1, 0, 0, 0.5], extraProperties: { CustomFoo: 'baz' } })
      .expect(200)
      .expect(res => {
        expect(res.body).toMatchObject({ id: 1, name: 'Custom Hull', isCustom: true, textureId: [9, 8, 7], slab: 3 });
      });

    const customXml = fs.readFileSync(path.join(game, 'customBlockConfig', 'BlockConfigImport.xml'), 'utf8');
    expect(customXml).toContain('Custom Hull');
    expect(customXml).toContain('<CustomFoo>baz</CustomFoo>');

    await request(app)
      .get('/blocks/1')
      .expect(200)
      .expect(res => expect(res.body).toMatchObject({ name: 'Custom Hull', isCustom: true, effectArmor: { Kinetic: 2 } }));

    await request(app)
      .post('/blocks').set('If-Match', await revision())
      .send({ name: 'Created Block', textureId: [3], extraProperties: { FullName: 'Created Full' } })
      .expect(201)
      .expect(res => {
        expect(res.body).toMatchObject({ id: 1000, name: 'Created Block', xmlTypeName: '1000', isCustom: true });
      });

    await request(app).put('/blocks/999').set('If-Match', await revision()).send({ name: 'nope' }).expect(404);
  });

  it('deletes only custom blocks and preserves vanilla blocks', async () => {
    await request(app).delete('/blocks/2').set('If-Match', await revision()).expect(403);
    await request(app).delete('/blocks/999').set('If-Match', await revision()).expect(404);

    let createdId = 0;
    await request(app).post('/blocks').set('If-Match', await revision()).send({ name: 'Delete Me' }).expect(201).expect(res => { createdId = res.body.id; });
    await request(app).delete(`/blocks/${createdId}`).set('If-Match', await revision()).expect(200).expect(res => expect(res.body).toEqual({ ok: true, deletedId: createdId }));
    await request(app).get(`/blocks/${createdId}`).expect(404);
  });

  it('requires matching catalogue preconditions and rejects malformed route IDs', async () => {
    const old = await revision();
    await request(app).post('/blocks').send({}).expect(428);
    await request(app).put('/blocks/1').send({}).expect(428);
    await request(app).delete('/blocks/1').expect(428);
    await request(app).post('/blocks').set('If-Match', '*').send({}).expect(409)
      .expect(res => expect(res.body.error).toContain('Reload, then use Revert'));
    await request(app).put('/blocks/1').set('If-Match', old).send({ hp: 101 }).expect(200);
    await request(app).put('/blocks/1').set('If-Match', old).send({ hp: 102 }).expect(409)
      .expect(res => {
        expect(res.body.error).toContain('Reload, then use Revert');
        expect(res.body.error).toContain('Copy any edits');
      });
    await request(app).delete('/blocks/1x').set('If-Match', await revision()).expect(400);
    await request(app).get('/blocks/nope').expect(400);
    await request(app).put('/blocks/1').set('If-Match', await revision()).send({ hp: -1 }).expect(400);
  });

  it('returns 500 when config is missing', async () => {
    fs.rmSync(path.join(tmp, 'SMToolConfig.json'));
    await request(app).get('/blocks').expect(500).expect(res => expect(res.body.error).toContain('SMToolConfig.json not found'));
  });

  it('prepares an installation selected after launch only once', async () => {
    const load = vi.spyOn(catalog, 'startupCatalogue');
    try {
      await request(app).get('/blocks').expect(200);
      await request(app).get('/blocks').expect(200);
      expect(load).toHaveBeenCalledOnce();
      expect(load).toHaveBeenCalledWith(game);
    } finally { load.mockRestore(); }
  });

  it('shares in-flight startup and retries a failed warmup using the current source', async () => {
    let fail!: (error: Error) => void;
    const pending = new Promise<catalog.Catalogue>((_, reject) => { fail = reject; });
    const load = vi.spyOn(catalog, 'startupCatalogue').mockReturnValueOnce(pending);
    let result!: Promise<unknown>;
    const entered = new Promise<void>(resolve => {
      const probe = express();
      probe.use((_req, _res, next) => { next(); resolve(); });
      probe.use(app);
      result = request(probe).get('/blocks').expect(200).then(response => response.body);
    });
    function start() { return expect(warmBlockCache()).rejects.toThrow('interrupted'); }
    const first = start(), second = start();
    await entered;
    expect(load).toHaveBeenCalledOnce();
    fail(new Error('interrupted'));
    await Promise.all([first, second]);
    expect(await result).toHaveLength(2);
    load.mockRestore();
  });
  it('warms Decoder models and exposes sorted unique valid icons', async () => {
    expect(await warmBlockCache()).toEqual({ dir: game, count: 2 });
    expect(getBlockIconIds()).toEqual([5, 6]);
    fs.appendFileSync(path.join(game, 'data/config/BlockTypes.properties'), 'BAD=3\nFRACTION=4\n');
    fs.writeFileSync(path.join(game, 'data/config/BlockConfig.xml'), '<Config><Block type="BAD" name="Bad" icon="-1"/><Block type="FRACTION" name="Fraction" icon="1.5"/></Config>');
    expect(getBlockIconIds()).toEqual([]);
  });

  it('returns safe JSON errors for an unset installation and inaccessible catalogue', async () => {
    fs.writeFileSync(path.join(tmp, 'SMToolConfig.json'), JSON.stringify({ starmadeDir: '' }));
    await request(app).get('/blocks').expect(400);
    fs.writeFileSync(path.join(tmp, 'SMToolConfig.json'), JSON.stringify({ starmadeDir: game }));
    fs.unlinkSync(path.join(game, 'data/config/BlockTypes.properties'));
    await request(app).get('/blocks').expect(500).expect(res => expect(res.body.error).not.toContain(game));
  });
});
