import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { manifest } from './distribution.mjs';

test('workspace and registry packages declare the same license', () => {
  const read = path => JSON.parse(readFileSync(path, 'utf8'));
  const { license } = read('package.json');
  assert.equal(license, 'MIT');
  const lock = read('package-lock.json');
  for (const dir of ['', 'client', 'server']) {
    assert.equal(read(join(dir, 'package.json')).license, license);
    assert.equal(lock.packages[dir].license, license);
  }
  for (const target of ['github', 'npmjs']) assert.equal(manifest(target).license, license);
});

test('both registries use the same runtime and no workspace paths', () => {
  const npm = manifest('npmjs');
  const github = manifest('github');
  assert.equal(npm.name, 'starmade-blockeditor');
  assert.equal(github.name, '@blackcancer/starmade-blockeditor');
  assert.equal(npm.publishConfig.registry, 'https://registry.npmjs.org');
  assert.equal(github.publishConfig.registry, 'https://npm.pkg.github.com');
  assert.deepEqual(npm.dependencies, github.dependencies);
  const { 'starmade-decoder': decoder, ...registry } = npm.dependencies;
  assert.equal(decoder, 'https://github.com/blackcancer/StarMade-Decoder/releases/download/v2.5.4/starmade-decoder-2.5.4.tgz');
  for (const version of Object.values(registry)) assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.throws(() => manifest('unknown'), /registry/);
});

test('Node 24 is the default for development, CI and registry packages', () => {
  const read = path => readFileSync(path, 'utf8');
  assert.equal(read('.nvmrc').trim(), '24');
  for (const dir of ['', 'client', 'server']) {
    assert.equal(JSON.parse(read(join(dir, 'package.json'))).engines.node, '>=24.0.0');
  }
  for (const target of ['github', 'npmjs']) assert.equal(manifest(target).engines.node, '>=24.0.0');
  for (const workflow of ['packages', 'validation']) {
    assert.match(read('.github/workflows/' + workflow + '.yml'), /node-version: '24'/);
  }
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.packages['node_modules/starmade-3d'].version, '1.5.0');
});
