/** Install and exercise each release tarball outside the development workspace. */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import lock from '../package-lock.json' with { type: 'json' };
import { manifest } from './distribution.mjs';

for (const target of ['npmjs', 'github']) {
  const pkg = manifest(target);
  const filename = pkg.name.replace('@', '').replace('/', '-') + '-' + pkg.version + '.tgz';
  test('Install and start ' + filename, async t => {
    const cwd = mkdtempSync(join(tmpdir(), 'editor-consumer-'));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const archive = resolve('release', 'v' + pkg.version, filename);
    const files = execFileSync('tar', ['tzf', archive], { encoding: 'utf8' });
    assert.doesNotMatch(files, /\.test\.js|SMToolConfig\.json|\.npmrc|\.env\b|\.tgz/);
    assert.match(files, /package\/server\/dist\/services\/blockWorker\.js/);
    assert.match(files, /package\/notices\/starmade-3d\/LICENSE/);
    execFileSync('npm', ['install', '--no-fund', '--no-audit', archive], { cwd, stdio: 'inherit' });
    const read = file => JSON.parse(readFileSync(join(cwd, file), 'utf8'));
    assert.deepEqual(read('node_modules/' + pkg.name + '/package.json'), pkg);
    assert.deepEqual(readFileSync(join(cwd, 'node_modules', pkg.name, 'LICENSE')), readFileSync('LICENSE'));
    const decoder = 'node_modules/starmade-decoder';
    assert.equal(read('package-lock.json').packages[decoder].integrity, lock.packages[decoder].integrity);

    const probe = createServer().listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const port = String(probe.address().port);
    await new Promise(done => probe.close(done));
    const env = { PATH: process.env.PATH, HOME: cwd, PORT: port };
    const child = spawn('node_modules/.bin/starmade-blockeditor', { cwd, env, stdio: ['ignore', 'pipe', 'inherit'] });
    const exited = once(child, 'exit');
    try {
      const lines = createInterface({ input: child.stdout });
      const [message] = await once(lines, 'line', { signal: AbortSignal.timeout(15000) });
      const base = 'http://127.0.0.1:' + port;
      assert.ok(message.includes(base));
      const health = await fetch(base + '/api/health');
      assert.deepEqual(await health.json(), { ok: true, version: pkg.version, mode: 'production' });
      const html = await (await fetch(base)).text();
      assert.match(html, /StarMade Block Editor/);
      assert.match(html, /\/assets\/index-.*\.js/);
      for (const [, path] of html.matchAll(/(?:src|href)="(\/[^"]+)"/g)) {
        const response = await fetch(base + path);
        assert.equal(response.status, 200);
        assert.doesNotMatch(response.headers.get('content-type'), /text\/html/);
        assert.ok((await response.arrayBuffer()).byteLength > 0);
      }
      const config = await (await fetch(base + '/api/config')).json();
      assert.equal(config.starmadeDir, '');
      assert.equal(config.isValid, false);
      assert.ok(existsSync(join(cwd, 'SMToolConfig.json')));
    } finally {
      child.kill();
      await exited;
    }
  });
}
