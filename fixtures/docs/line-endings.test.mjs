// The checks match text across lines and compare files by hash, so a checkout that rewrites line
// endings (git's autocrlf, on by default on Windows) breaks both. .gitattributes must win over it.
//   node --test "fixtures/docs/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ENGINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SAMPLES = ['fixtures/golden/screen-home.html', 'runtime/ui-sdk/web/chunks/C9AP1ZNd.js', 'scripts/contract-guard.mjs'];

function checkoutWithAutocrlf({ attributes }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'line-endings-'));
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'core.autocrlf=true', '-c', 'core.safecrlf=false', '-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args[0]}: ${r.stderr}`);
  };
  const files = [...SAMPLES, ...(attributes && existsSync(path.join(ENGINE, '.gitattributes')) ? ['.gitattributes'] : [])];
  for (const rel of files) {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    cpSync(path.join(ENGINE, rel), path.join(dir, rel));
  }
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 't');
  for (const rel of SAMPLES) rmSync(path.join(dir, rel));
  git('checkout', '-q', '--', '.');
  const rewritten = SAMPLES.filter((rel) => readFileSync(path.join(dir, rel), 'utf8').includes('\r\n'));
  rmSync(dir, { recursive: true, force: true });
  return rewritten;
}

test('without .gitattributes, autocrlf rewrites the sample files (the fault is real)', () => {
  assert.deepEqual(checkoutWithAutocrlf({ attributes: false }), SAMPLES);
});

test('with the shipped .gitattributes, a checkout under autocrlf keeps every line ending', () => {
  assert.deepEqual(checkoutWithAutocrlf({ attributes: true }), []);
});

test('release-check admits .gitattributes to the release', () => {
  const r = spawnSync(process.execPath, [path.join(ENGINE, 'scripts', 'release-check.mjs'), '--skip-fresh'], { encoding: 'utf8' });
  assert.ok(existsSync(path.join(ENGINE, '.gitattributes')), '.gitattributes ships');
  assert.doesNotMatch(r.stdout, /not on the ship allowlist: \.gitattributes/);
});
