/** Compare production catalogue operations using disposable game configuration files. */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { getCatalogue, mutateCatalogue } from '../server/dist/services/blockCatalog.js';
import { createApp } from '../server/dist/app.js';

assert(process.env.STARMADE_DIR, 'Set STARMADE_DIR to a readable StarMade installation.');
const source = path.resolve(process.env.STARMADE_DIR);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'editor-bench-'));
const cwd = process.cwd();
const results = {};
let server;
async function measure(name, count, task) {
  const ms = [];
  for (let i = 0; i < count; i++) {
    const start = performance.now();
    await task(i);
    ms.push(performance.now() - start);
  }
  results[name] = ms.sort((a, b) => a - b)[Math.floor(count / 2)];
}

try {
  fs.mkdirSync(path.join(root, 'data/config'), { recursive: true });
  for (const file of ['BlockConfig.xml', 'BlockTypes.properties']) {
    fs.copyFileSync(path.join(source, 'data/config', file), path.join(root, 'data/config', file));
  }
  process.chdir(root);
  process.env.EDITOR_FIXED_STARMADE_DIR = root;
  fs.writeFileSync('SMToolConfig.json', JSON.stringify({ starmadeDir: root }));
  let snapshot;
  await measure('cold', 1, () => { snapshot = getCatalogue(root); });
  results.blocks = snapshot.blocks.size;
  await measure('read', 31, () => assert.equal(getCatalogue(root).revision, snapshot.revision));

  const app = createApp({ production: true, accessToken: '', publicOrigin: '' });
  server = app.listen(0, '127.0.0.1');
  // Synchronous disk benchmarks can outlive Node's default idle socket timeout.
  server.keepAliveTimeout = 120_000;
  await new Promise(resolve => server.once('listening', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/blocks';
  let all;
  await measure('firstList', 1, async () => {
    const response = await fetch(url);
    const json = await response.text();
    results.fullJsonBytes = Buffer.byteLength(json);
    all = JSON.parse(json);
  });
  assert.equal(all.length, results.blocks);
  const id = all[0].id;
  const headers = { 'If-None-Match': '"' + snapshot.revision + '"', 'Cache-Control': 'max-age=0' };
  await measure('revalidate', 11, async () => assert.equal((await fetch(url, { headers })).status, 304));
  await measure('getOne', 11, async () => assert.equal((await (await fetch(url + '/' + id)).json()).id, id));
  await measure('getAll', 7, async () => assert.equal((await (await fetch(url)).json()).length, results.blocks));
  await measure('update', 5, i => {
    snapshot = mutateCatalogue(root, snapshot.revision, { kind: 'update', id, patch: { hp: 300 + i } });
    assert.equal(snapshot.blocks.get(id).hp, 300 + i);
  });
  headers['If-None-Match'] = '"' + snapshot.revision + '"';
  await measure('saveAndRefresh', 5, async i => {
    const saved = await fetch(url + '/' + id, {
      method: 'PUT',
      headers: { 'If-Match': headers['If-None-Match'], 'Content-Type': 'application/json' },
      body: JSON.stringify({ hp: 400 + i }),
    });
    assert.equal(saved.status, 200);
    const updated = await saved.json();
    assert.equal(updated.hp, 400 + i);
    const refreshed = await fetch(url, { headers });
    assert.equal(refreshed.status, 200);
    headers['If-None-Match'] = refreshed.headers.get('etag');
    const rows = await refreshed.json();
    assert.equal(rows.length, results.blocks);
    assert.equal(rows[0].hp, 400 + i);
    assert.equal(rows[0].revision, updated.revision);
    all = rows;
  });
  async function saveAndMerge(i, draft) {
    const since = headers['If-None-Match'];
    const saved = await fetch(url + '/' + id, {
      method: 'PUT',
      headers: { 'If-Match': since, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...draft, hp: 500 + i }),
    });
    assert.equal(saved.status, 200);
    const updated = await saved.json();
    assert.equal(updated.hp, 500 + i);
    const refreshed = await fetch(url + '?since=' + encodeURIComponent(since), { headers });
    assert.equal(refreshed.status, 200);
    const json = await refreshed.text();
    const delta = JSON.parse(json);
    if (Array.isArray(delta)) {
      // Older servers ignore the query parameter and return the entire list.
      headers['If-None-Match'] = refreshed.headers.get('etag');
      all = delta;
      assert.equal(all.length, results.blocks);
      assert.equal(all[0].hp, updated.hp);
      results.refreshMode = 'full';
      return;
    }
    results.refreshMode = 'incremental';
    assert.equal(delta.since, since);
    assert.equal(delta.rows.length, 1);
    results.deltaJsonBytes = Buffer.byteLength(json);
    headers['If-None-Match'] = refreshed.headers.get('etag');
    const next = new Map(all.map(block => [block.id, block]));
    for (const removed of delta.removed) next.delete(removed);
    for (const block of delta.rows) next.set(block.id, block);
    all = [...next.values()].sort((a, b) => a.id - b.id)
      .map(block => ({ ...block, revision: headers['If-None-Match'].slice(1, -1) }));
    assert.equal(all[0].hp, updated.hp);
  }
  await measure('saveAndMerge', 5, i => saveAndMerge(i, {}));
  assert.deepEqual(all, await (await fetch(url)).json());
  await measure('draftAndMerge', 5, i => saveAndMerge(100 + i, all[0]));
  assert.deepEqual(all, await (await fetch(url)).json());
  console.log(JSON.stringify(results));
} finally {
  server?.close();
  process.chdir(cwd);
  fs.rmSync(root, { recursive: true, force: true });
}
