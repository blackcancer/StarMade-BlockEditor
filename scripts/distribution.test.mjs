import test from 'node:test';
import assert from 'node:assert/strict';
import { manifest } from './distribution.mjs';

test('both registries use the same runtime and no workspace paths', () => {
  const npm = manifest('npmjs');
  const github = manifest('github');
  assert.equal(npm.name, 'starmade-blockeditor');
  assert.equal(github.name, '@blackcancer/starmade-blockeditor');
  assert.equal(npm.publishConfig.registry, 'https://registry.npmjs.org');
  assert.equal(github.publishConfig.registry, 'https://npm.pkg.github.com');
  assert.deepEqual(npm.dependencies, github.dependencies);
  assert.equal(npm.dependencies['starmade-decoder'], '2.5.0');
  for (const version of Object.values(npm.dependencies)) assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.throws(() => manifest('unknown'), /registry/);
});
