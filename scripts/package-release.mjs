/** Assemble release files from a clean checkout after validation. Never publish. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import lock from '../package-lock.json' with { type: 'json' };
import { manifest } from './distribution.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
assert.equal(git('status', '--porcelain'), '', 'Commit changes before packaging HEAD');
const tag = 'v' + manifest('npmjs').version;
const base = 'StarMade-BlockEditor-' + tag;
const out = resolve('release', tag);
const temp = mkdtempSync(join(tmpdir(), 'editor-pack-'));
const stage = join(temp, 'package');
const notes = 'RELEASE_NOTES_' + tag + '.md';
const files = [base + '.zip', notes, 'COMMIT'];
mkdirSync(out, { recursive: true });
try {
  git('archive', '--format=zip', '--prefix=' + base + '/', '-o', join(out, files[0]), 'HEAD', '--', '.', ':(exclude).github');
  cpSync('docs/' + notes, join(out, notes));
  writeFileSync(join(out, 'COMMIT'), git('rev-parse', 'HEAD') + '\n');

  cpSync('client/dist', join(stage, 'client/dist'), { recursive: true });
  cpSync('docs', join(stage, 'docs'), { recursive: true });
  for (const file of ['README.md', 'CHANGELOG.md', 'LICENSE']) cpSync(file, join(stage, file));
  for (const src of git('ls-files', 'server/src/*.ts').split('\n')) {
    if (src.endsWith('.test.ts')) continue;
    const file = src.replace('/src/', '/dist/').replace(/\.ts$/, '.js');
    cpSync(file, join(stage, file));
  }
  // Preserve redistribution notices, including transitive browser dependencies.
  for (const [dir, pkg] of Object.entries(lock.packages)) {
    if (!dir.includes('node_modules/') || pkg.dev || pkg.link || !existsSync(dir)) continue;
    const entries = readdirSync(dir);
    for (const file of entries.filter(f => /^(licen[cs]e|third_party_notices|notice)\b/i.test(f))) {
      cpSync(join(dir, file), join(stage, 'notices', dir.replaceAll('node_modules/', ''), file), { recursive: true });
    }
  }
  mkdirSync(join(stage, 'bin'));
  writeFileSync(join(stage, 'bin/editor.js'), "#!/usr/bin/env node\nprocess.env.NODE_ENV = 'production';\nawait import('../server/dist/index.js');\n", { mode: 0o755 });
  for (const target of ['npmjs', 'github']) {
    writeFileSync(join(stage, 'package.json'), JSON.stringify(manifest(target), null, 2) + '\n');
    const filename = execFileSync('npm', ['pack', '--silent', '--ignore-scripts', '--pack-destination', out], { cwd: stage, encoding: 'utf8' }).trim();
    files.push(filename);
  }
  const sums = files.map(file => createHash('sha256').update(readFileSync(join(out, file))).digest('hex') + '  ' + file);
  writeFileSync(join(out, 'SHA256SUMS'), sums.join('\n') + '\n');
  console.log(sums.join('\n'));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
