// release-check.mjs and the lint's negative fixtures: a fixture plants its fault in the file type
// the lint reads (a .tsx component, a .ts theme), and the release check ships by a default-deny
// list of file types. Those two are admitted under fixtures/lint/ only; anywhere else they are
// still refused by name, and no third type is admitted with them (the fixture for a file the
// lint does not read uses a type that ships already). Each case runs the real script inside a
// throwaway copy of this tree.
//   node --test "fixtures/lint/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ENGINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SKIP = new Set(['node_modules', '.git', '.omc', '.render', '.report']);

// The clean-tree lines of release-check's output for a copy of the tree with `extra` files added.
function cleanTree(extra = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'release-types-'));
  try {
    cpSync(ENGINE, dir, { recursive: true, filter: (src) => !SKIP.has(path.basename(src)) });
    for (const [name, text] of Object.entries(extra)) {
      mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      writeFileSync(path.join(dir, name), text);
    }
    const r = spawnSync(process.execPath, [path.join(dir, 'scripts', 'release-check.mjs'), '--skip-fresh'], { encoding: 'utf8' });
    return r.stdout.split('\n').filter((l) => /ship allowlist|every shipped file is allowlisted/.test(l)).join('\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('the fixtures hold both file types, so the case below reads something', () => {
  const held = new Set(readdirSync(path.join(ENGINE, 'fixtures', 'lint'), { recursive: true }).map((f) => path.extname(String(f))));
  for (const ext of ['.tsx', '.ts']) assert.ok(held.has(ext), `no ${ext} file under fixtures/lint`);
});

test('a .tsx or .ts file of a lint fixture is on the ship list', () => {
  assert.match(cleanTree(), /PASS\s+every shipped file is allowlisted/);
});

test('the same file types anywhere else are still refused, by name', () => {
  // A script folder, the folder above the fixtures, a folder whose name only starts the same way,
  // and two more file types inside the fixtures folder itself.
  const elsewhere = ['scripts/Card.tsx', 'fixtures/theme.ts', 'fixtures/lint-more/Card.tsx', 'fixtures/lint/Panel.vue', 'fixtures/lint/notes.svelte'];
  const out = cleanTree(Object.fromEntries(elsewhere.map((name) => [name, 'x\n'])));
  assert.match(out, /FAIL\s+file type not on the ship allowlist: /);
  for (const name of elsewhere) assert.ok(out.includes(name), `${name} not refused: ${out}`);
  assert.doesNotMatch(out, /fixtures\/lint\/raw-hex/);
});
