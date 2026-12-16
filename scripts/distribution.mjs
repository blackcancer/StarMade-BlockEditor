/** Build standalone registry manifests from the reviewed workspace lock. */
import assert from 'node:assert/strict';
import root from '../package.json' with { type: 'json' };
import server from '../server/package.json' with { type: 'json' };
import client from '../client/package.json' with { type: 'json' };
import lock from '../package-lock.json' with { type: 'json' };

export function manifest(target) {
  assert(['npmjs', 'github'].includes(target), 'Unknown registry');
  assert.equal(root.version, server.version);
  assert.equal(root.version, client.version);
  const github = target === 'github';
  const dependencies = {};
  for (const name of Object.keys(server.dependencies)) {
    assert(!lock.packages['server/node_modules/' + name], 'Review nested dependency ' + name);
    dependencies[name] = lock.packages['node_modules/' + name].version;
  }
  // The SDK release is available on GitHub ahead of the public npm registry.
  const version = dependencies['starmade-decoder'];
  dependencies['starmade-decoder'] = `https://github.com/blackcancer/StarMade-Decoder/releases/download/v${version}/starmade-decoder-${version}.tgz`;
  return {
    name: github ? '@blackcancer/' + root.name : root.name,
    version: root.version,
    description: root.description,
    license: root.license,
    engines: root.engines,
    repository: { type: 'git', url: 'git+https://github.com/blackcancer/StarMade-BlockEditor.git' },
    type: 'module',
    bin: { [root.name]: 'bin/editor.js' },
    publishConfig: { registry: github ? 'https://npm.pkg.github.com' : 'https://registry.npmjs.org' },
    dependencies,
  };
}
