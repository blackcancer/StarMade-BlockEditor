/** Measure XML startup in fresh processes and verify every HTTP row across restarts. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { warmBlockCache } from '../server/dist/api/blocks.js';
import { createApp } from '../server/dist/app.js';

if (process.argv[2] === '--sample') {
  const app = createApp({ production: true, publicOrigin: '', accessToken: '' });
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const url = 'http://127.0.0.1:' + server.address().port + '/api/blocks';
    const start = performance.now();
    const { count } = await warmBlockCache();
    const loaded = performance.now();
    const result = await fetch(url);
    assert.equal(result.status, 200);
    const rows = await result.json();
    const ready = performance.now();
    assert.equal(rows.length, count);
    const hash = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
    console.log(JSON.stringify({ count, hash, load: loaded - start, ready: ready - start }));
  } finally { server.close(); }
} else {
  assert(process.env.STARMADE_DIR, 'Set STARMADE_DIR to the game installation.');
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'editor-startup-'));
  const root = path.join(cwd, 'game');
  try {
    fs.mkdirSync(path.join(root, 'data/config'), { recursive: true });
    for (const name of ['BlockConfig.xml', 'BlockTypes.properties']) {
      const file = path.join('data/config', name);
      fs.copyFileSync(path.join(process.env.STARMADE_DIR, file), path.join(root, file));
    }
    fs.writeFileSync(path.join(cwd, 'SMToolConfig.json'), JSON.stringify({ starmadeDir: root }));
    const run = script => {
      const sample = spawnSync(process.execPath, [script, '--sample'], {
        cwd, encoding: 'utf8', env: { ...process.env, EDITOR_FIXED_STARMADE_DIR: root },
      });
      assert.equal(sample.status, 0, sample.stderr);
      return JSON.parse(sample.stdout);
    };
    const references = [], builds = [], restarts = [];
    const median = samples => {
      const field = key => samples.map(sample => sample[key]).sort((a, b) => a - b)[2];
      return { load: field('load'), ready: field('ready') };
    };
    for (let i = 0; i < 5; i++) {
      fs.rmSync(path.join(cwd, '.blockeditor-vanilla.cache'), { force: true });
      if (process.env.BASELINE_SCRIPT) references.push(run(path.resolve(process.env.BASELINE_SCRIPT)));
      // The reference build may itself create a compatible index.
      fs.rmSync(path.join(cwd, '.blockeditor-vanilla.cache'), { force: true });
      builds.push(run(process.argv[1]));
      restarts.push(run(process.argv[1]));
    }
    const { hash, count } = builds[0];
    for (const sample of [...references, ...builds, ...restarts]) assert.equal(sample.hash, hash);
    console.log(JSON.stringify({ count, hash, reference: references.length ? median(references) : null,
      initial: median(builds), restart: median(restarts) }));
  } finally { fs.rmSync(cwd, { force: true, recursive: true }); }
}
