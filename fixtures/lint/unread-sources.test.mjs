// adherence-lint: a file the lint was pointed at and did not read is said, and .ts is read.
//   node --test "fixtures/lint/*.test.mjs"
// A theme.ts that holds every colour of a ported project used to be skipped without a word: nine
// of ten files counted, nothing printed about the tenth, and the run read as clean. Two halves:
// a .ts file is a script file and is read by the script rules; and every file under --src that is
// not read is named in one SKIP row, by type, unless its type is on the short list of what holds
// no style a person wrote (images, fonts, data and documents) or is a module script, the tree's
// own tooling. Silence is the closed list: a type the lint has never heard of is named. An
// extension is matched without regard to case. Each case runs the real CLI with --json on a
// throwaway source tree, against the neutral em-dash fixture lock. The harness is repeated here,
// not imported: a test file that imports another runs that file's cases a second time.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', '..', 'scripts', 'adherence-lint.mjs');
const BASE_LOCK = readFileSync(path.join(HERE, 'em-dash', 'design-lock.json'), 'utf8');
const TOKENS = readFileSync(path.join(HERE, 'em-dash', 'tokens.dtcg.json'));
const PAGE = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<title>t</title>\n</head>\n<body>\n<p>x</p>\n</body>\n</html>\n';

// files: { 'screen.html': '...', 'src/App.vue': '...' }. `lock` edits the parsed base lock.
// Returns { findings, summary, exit, human } of one run; `args` are added to the command line.
function lint(files, { lock = (l) => l, args = [] } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'lint-unread-'));
  try {
    writeFileSync(path.join(dir, 'design-lock.json'), JSON.stringify(lock(JSON.parse(BASE_LOCK))));
    writeFileSync(path.join(dir, 'tokens.dtcg.json'), TOKENS);
    for (const [name, text] of Object.entries({ 'screen.html': PAGE, ...files })) {
      mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      writeFileSync(path.join(dir, name), text);
    }
    const base = [CLI, '--lock', path.join(dir, 'design-lock.json'), ...args];
    const r = spawnSync(process.execPath, [...base, '--json'], { encoding: 'utf8' });
    assert.notEqual(r.status, 2, `lint setup error: ${r.stderr}`);
    const rows = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
    return { findings: rows.filter((x) => x.type === 'finding'), summary: rows.at(-1), exit: r.status,
      human: spawnSync(process.execPath, base, { encoding: 'utf8' }).stdout };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
// The SKIP rows that say what was not read.
const unread = (run) => run.findings.filter((x) => x.section === 'unreadable-values' && x.level === 'SKIP');
const rawHex = (run) => run.findings.filter((x) => x.section === 'raw-hex').map((x) => `${x.file}:${x.line} ${x.level}`).sort();

// ---------------------------------------------------------------- .ts is read
test('a theme.ts that holds a raw hex and a raw rgb() is read: two errors, on their lines', () => {
  const run = lint({ 'theme.ts': "export const theme = {\n  primary: '#ff0022',\n  ink: 'rgb(10, 20, 30)',\n} as const;\n" });
  assert.deepEqual(rawHex(run), ['theme.ts:2 ERROR', 'theme.ts:3 ERROR'], JSON.stringify(run.findings));
  assert.equal(run.exit, 1);
  assert.equal(run.summary.files, 2, 'the page and theme.ts are both counted as read');
});

test('a .ts file is read by the script rules: a field named like a text attribute fires, a built style value warns', () => {
  const run = lint({ 'store.ts': 'export class Store {\n  title = "#222b45";\n  paint(el: HTMLElement, c: string) { el.style.color = `${c}`; }\n}\n' });
  assert.deepEqual(rawHex(run), ['store.ts:2 ERROR']);
  const built = run.findings.filter((x) => x.section === 'unreadable-values' && x.level === 'WARN');
  assert.equal(built.length, 1, JSON.stringify(run.findings));
  assert.equal(built[0].file, 'store.ts');
});

// ---------------------------------------------------------------- an extension in capitals
test('an extension is matched without regard to case: read where the type is read, named where it is not', () => {
  const run = lint({
    'Page.HTML': PAGE.replace('<p>x</p>', '<p style="color: #ff0011">x</p>'),
    'S.CSS': '.a { color: #ff0022; }\n',
    'Comp.TSX': 'export const c = "#ff0033";\n',
    'Theme.Ts': 'export const t = "#ff0044";\n',
    'App.VUE': '<template><p style="color: #ff0055">x</p></template>\n',
    'LOGO.PNG': 'x\n',
    'Tool.MJS': 'x\n',
  });
  assert.deepEqual(rawHex(run), ['Comp.TSX:1 ERROR', 'Page.HTML:7 ERROR', 'S.CSS:1 ERROR', 'Theme.Ts:1 ERROR'], JSON.stringify(run.findings));
  assert.equal(run.summary.files, 5);
  assert.equal(run.summary.html, 2);
  assert.match(unread(run)[0].detail, /^1 file\(s\) under --src were not read: \.vue \(1, first: App\.VUE\) —/);
});

// ---------------------------------------------------------------- what was not read is said
test('files of a type no section reads are named in one SKIP row, with a count and a first file per type', () => {
  const run = lint({
    'src/App.vue': '<template><p style="color: #ff0011">x</p></template>\n',
    'src/Card.vue': '<template><p>y</p></template>\n',
    'styles/main.scss': '$brand: #ff0011;\n.a { color: $brand; }\n',
  });
  const rows = unread(run);
  assert.equal(rows.length, 1, JSON.stringify(run.findings));
  assert.equal(rows[0].file, '(src)');
  assert.match(rows[0].detail, /^3 file\(s\) under --src were not read: /);
  assert.match(rows[0].detail, /\.vue \(2, first: src\/App\.vue\)/);
  assert.match(rows[0].detail, /\.scss \(1, first: styles\/main\.scss\)/);
  assert.match(rows[0].detail, /unchecked, not clean/);
  // The row adds nothing else: the same tree without those files has the same result and the
  // same findings (the bare page is not a clean one for this lock, so the result is not 0).
  const bare = lint({});
  assert.equal(run.exit, bare.exit, 'a SKIP row never changes the result');
  assert.deepEqual(run.findings.filter((x) => x !== rows[0]), bare.findings, 'nothing in an unread file is judged');
  assert.equal(run.summary.skips, bare.summary.skips + 1);
});

test('files read plus files named is every file that is not an asset, a document or a tool', () => {
  const run = lint({ 'a.css': '.a { margin: 0; }\n', 'b.tsx': 'export const B = () => <p>x</p>;\n', 'c.ts': 'export const c = 1;\n', 'd.js': 'export const d = 1;\n',
    'e.jsx': 'export const E = () => <p>x</p>;\n', 'f.svelte': '<p>x</p>\n', 'g.astro': '<p>x</p>\n', 'h.less': '.a { margin: 0; }\n', 'notes.md': 'x\n', 'data.json': '{}\n', 'build.mjs': 'x\n' });
  assert.equal(run.summary.files, 6, 'screen.html, a.css, b.tsx, c.ts, d.js, e.jsx');
  assert.match(unread(run)[0].detail, /^3 file\(s\) under --src were not read: /);
});

test('markup, stylesheet languages, templates and a type the lint has never heard of are all named', () => {
  const types = ['.htm', '.xhtml', '.vue', '.svelte', '.mdx', '.scss', '.less', '.pcss', '.hbs', '.twig', '.swift', '.zzz'];
  const run = lint(Object.fromEntries(types.map((t) => [`x${t}`, 'x\n'])));
  const detail = unread(run)[0].detail;
  assert.match(detail, new RegExp(`^${types.length} file\\(s\\) under --src were not read: `));
  for (const t of types) assert.ok(detail.includes(`${t} (1, first: x${t})`), `${t} missing: ${detail}`);
  assert.doesNotMatch(detail, /more type/);
});

test('a file with no extension is named as that', () => {
  assert.match(unread(lint({ 'Procfile': 'x\n', 'src/Makefile': 'x\n' }))[0].detail, /^2 file\(s\) under --src were not read: \(no extension\) \(2, first: Procfile\) —/);
});

test('the row cannot flood: twelve types are listed, the rest are counted', () => {
  const files = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`f${String(i).padStart(2, '0')}.t${String(i).padStart(2, '0')}`, 'x\n']));
  files['g.t14'] = 'x\n';
  const detail = unread(lint(files))[0].detail;
  assert.match(detail, /^16 file\(s\) under --src were not read: \.t00 \(1, first: f00\.t00\), /);
  assert.match(detail, /\.t11 \(1, first: f11\.t11\), and 3 more type\(s\) \(4 file\(s\)\) —/);
  assert.doesNotMatch(detail, /\.t12/);
});

test('the first file of a type is the first by path, not the first the walk met', () => {
  // A walk that lists folders by name enters a/ before a-b/; by whole path a-b/x.vue comes first.
  // The row must not depend on the order a disk lists a folder in.
  const run = lint({ 'a/y.vue': 'x\n', 'a-b/x.vue': 'x\n' });
  assert.match(unread(run)[0].detail, /\.vue \(2, first: a-b\/x\.vue\)/);
});

test('the row is in the human report and in the section summary too', () => {
  const run = lint({ 'src/App.vue': '<template><p>x</p></template>\n' });
  assert.match(run.human, /^\[SKIP\] unreadable-values — \(src\) — 1 file\(s\) under --src were not read: \.vue \(1, first: src\/App\.vue\)/m);
  assert.match(run.human, /^ {2}unreadable-values +1 skipped$/m);
});

// ---------------------------------------------------------------- what is not named
test('a tree where everything is read has no such row', () => {
  assert.deepEqual(unread(lint({ 'a.css': '.a { margin: 0; }\n', 'theme.ts': 'export const t = 1;\n', 'notes.md': 'x\n', 'logo.svg': '<svg/>\n' })), []);
});

test('an image, a font, a data file and a document are not named: the closed list of silence', () => {
  const types = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.ico', '.bmp', '.svg', '.woff', '.woff2', '.ttf', '.otf', '.eot',
    '.json', '.md', '.txt', '.pdf', '.map', '.csv', '.yml', '.yaml'];
  assert.deepEqual(unread(lint(Object.fromEntries(types.map((t) => [`x${t}`, 'x\n'])))), []);
});

test('a module script is the tree\'s tooling: not read, not named, whether a receipt holds it or not', () => {
  const run = lint({ 'build.mjs': 'export const c = "#ff0011";\n', 'tokens.cjs': 'module.exports = { c: "#ff0011" };\n', 'a.mts': 'export const c = "#ff0011";\n', 'b.cts': 'export const c = "#ff0011";\n' });
  assert.deepEqual(unread(run), []);
  assert.deepEqual(rawHex(run), []);
  assert.equal(run.summary.files, 1);
});

test('a folder the walk does not enter is outside what the lint was pointed at: nothing in it is named', () => {
  const run = lint({ 'node_modules/pkg/index.vue': 'x\n', 'dist/app.vue': 'x\n', '.cache/a.vue': 'x\n', 'components-fixtures/a.vue': 'x\n' });
  assert.deepEqual(unread(run), []);
});

test('a generated bundle the walk leaves out by its name is not source: not read, not named', () => {
  const run = lint({ 'screen.preview.html': '<p style="color:#ff0011">x</p>\n', 'vendor.min.js': 'var c="#ff0011";\n', 'Charts.Min.JS': 'var c="#ff0022";\n', 'Deck.Preview.HTML': '<p style="color:#ff0033">x</p>\n' });
  assert.deepEqual(unread(run), []);
  assert.equal(run.summary.files, 1);
});

// ---------------------------------------------------------------- the receipt does not read a file
test('a file the provenance receipt holds by hash is still named: the hash says it has not changed, not that it was read', () => {
  const vue = '<template><p style="color: #ff0011">x</p></template>\n';
  const receipt = (l) => {
    l.meta.provenance.artifacts['Panel.vue'] = 'sha256:' + createHash('sha256').update(vue).digest('hex');
    return l;
  };
  assert.match(unread(lint({ 'Panel.vue': vue }, { lock: receipt }))[0].detail, /^1 file\(s\) under --src were not read: \.vue \(1, first: Panel\.vue\)/);
});

test('a lock from before the provenance receipt still gets the row', () => {
  const run = lint({ 'src/App.vue': 'x\n' }, { lock: (l) => { delete l.meta.provenance; return l; } });
  assert.match(unread(run)[0].detail, /^1 file\(s\) under --src were not read: \.vue \(1, first: src\/App\.vue\)/);
});

test('with --src wider than the lock folder, a file is named by its path under --src', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lint-unread-wide-'));
  try {
    mkdirSync(path.join(dir, 'captures', 'one'), { recursive: true });
    writeFileSync(path.join(dir, 'captures', 'one', 'design-lock.json'), BASE_LOCK);
    writeFileSync(path.join(dir, 'captures', 'one', 'tokens.dtcg.json'), TOKENS);
    writeFileSync(path.join(dir, 'captures', 'one', 'screen.html'), PAGE);
    writeFileSync(path.join(dir, 'captures', 'one', 'Card.vue'), 'x\n');
    writeFileSync(path.join(dir, 'App.vue'), 'x\n');
    const r = spawnSync(process.execPath, [CLI, '--lock', path.join(dir, 'captures', 'one', 'design-lock.json'), '--src', dir, '--json'], { encoding: 'utf8' });
    const rows = r.stdout.trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.section === 'unreadable-values' && x.level === 'SKIP');
    assert.equal(rows.length, 1, r.stdout);
    assert.match(rows[0].detail, /^2 file\(s\) under --src were not read: \.vue \(2, first: App\.vue\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the lint says the registry can emit the row: unreadable-values lists SKIP beside WARN', () => {
  const r = spawnSync(process.execPath, [CLI, '--list-sections', '--json'], { encoding: 'utf8' });
  const row = r.stdout.trim().split('\n').map((l) => JSON.parse(l)).find((x) => x.name === 'unreadable-values');
  assert.deepEqual(row.levels, ['WARN', 'SKIP']);
});
