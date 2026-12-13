import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHostRequire } from '../host-require.js';

const proxy = '@deepseek-ai/dsh-http-proxy';
const resources = mkdtempSync(join(tmpdir(), 'dsh-cost-meter-host-'));
const archive = join(resources, 'app.asar');
const unpacked = join(resources, 'app');
const explicit = join(resources, 'cli');
const invalid = join(resources, 'stale');
const noAsar = process.noAsar;

function makeHost(root, label) {
  const dependency = join(root, 'node_modules', proxy);
  mkdirSync(dependency, { recursive: true });
  writeFileSync(join(root, 'package.json'), '{}');
  writeFileSync(join(dependency, 'index.js'), `module.exports = ${JSON.stringify(label)};`);
}

try {
  // A directory fixture stands in for Electron's virtual filesystem inside an ASAR.
  process.noAsar = true;
  makeHost(archive, 'archive');
  assert.equal(createHostRequire({ resourcesPath: resources, installDir: '', entry: '' })(proxy), 'archive');

  makeHost(unpacked, 'unpacked');
  assert.equal(createHostRequire({ resourcesPath: resources, installDir: '', entry: '' })(proxy), 'unpacked');
  const archiveEntry = join(archive, 'lib', 'host.js');
  assert.equal(createHostRequire({ resourcesPath: resources, installDir: '', entry: archiveEntry })(proxy), 'archive');

  mkdirSync(invalid);
  writeFileSync(join(invalid, 'package.json'), '{}');
  assert.equal(createHostRequire({ resourcesPath: resources, installDir: invalid, entry: '' })(proxy), 'unpacked');

  makeHost(explicit, 'explicit');
  assert.equal(createHostRequire({ resourcesPath: resources, installDir: explicit, entry: archiveEntry })(proxy), 'explicit');
  assert.equal(createHostRequire({ resourcesPath: '', installDir: explicit, entry: '' })(proxy), 'explicit');
} finally {
  try { rmSync(resources, { recursive: true, force: true }); }
  finally { process.noAsar = noAsar; }
}
console.log('PASS: DSH Host resolution for unpacked Desktop, ASAR layout, active entry, and explicit or stale install paths');
