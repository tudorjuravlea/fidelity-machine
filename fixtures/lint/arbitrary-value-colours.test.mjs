// adherence-lint raw-hex: a colour written inside a utility's arbitrary value.
//   node --test "fixtures/lint/*.test.mjs"
// A utility framework writes a space inside an arbitrary value as "_": text-[hsl(0_100%_50%)] is
// the colour hsl(0 100% 50%), and shadow-[0_1px_#0a0b0d_inset] holds the hex #0a0b0d. Both are raw
// colours connected to no token, in a spelling the colour scanners did not read. Each case runs
// the real CLI with --json on a throwaway source tree, against the neutral em-dash fixture lock,
// and reads only the raw-hex section. The harness is repeated here, not imported: a test file
// that imports another runs that file's cases a second time.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', '..', 'scripts', 'adherence-lint.mjs');
const BASE_LOCK = readFileSync(path.join(HERE, 'em-dash', 'design-lock.json'), 'utf8');

// files: { 'screen.html': '...', 'a.tsx': '...' }. Returns the raw-hex findings only.
function rawColours(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'lint-arbitrary-'));
  try {
    writeFileSync(path.join(dir, 'design-lock.json'), BASE_LOCK);
    for (const [name, text] of Object.entries(files)) writeFileSync(path.join(dir, name), text);
    const r = spawnSync(process.execPath, [CLI, '--lock', path.join(dir, 'design-lock.json'), '--json'], { encoding: 'utf8' });
    assert.notEqual(r.status, 2, `lint setup error: ${r.stderr}`);
    return r.stdout.trim().split('\n').map((l) => JSON.parse(l))
      .filter((x) => x.type === 'finding' && x.section === 'raw-hex');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const page = (body, head = '') => `<!DOCTYPE html>\n<html lang="en">\n<head>\n<title>t</title>\n${head}</head>\n<body>\n${body}\n</body>\n</html>\n`;
// The same class list in an .html class attribute and in a .tsx className: [html findings, tsx findings].
const both = (classes) => [
  rawColours({ 'screen.html': page(`<p class="${classes}">x</p>`) }),
  rawColours({ 'screen.html': page('<p>x</p>'), 'a.tsx': `export const A = () => <p className="${classes}">x</p>;\n` }),
];
// Exactly one ERROR, in the file named, whose detail holds `text`.
function oneError(findings, file, text) {
  assert.equal(findings.length, 1, JSON.stringify(findings));
  assert.equal(findings[0].level, 'ERROR');
  assert.equal(findings[0].file, file);
  assert.ok(findings[0].detail.includes(text), `"${text}" not in: ${findings[0].detail}`);
}

// ---------------------------------------------------------------- one notation each
test('hsl() with underscores in an arbitrary value is a raw colour, in a class attribute and in TSX', () => {
  const [html, tsx] = both('p-2 text-[hsl(0_100%_50%)]');
  oneError(html, 'screen.html', 'raw colour hsl(0_100%_50%) = #ff0000 (1x)');
  oneError(tsx, 'a.tsx', 'raw colour hsl(0_100%_50%) = #ff0000 (1x)');
});

test('rgb() with underscores in an arbitrary value is a raw colour, in a class attribute and in TSX', () => {
  const [html, tsx] = both('ring-[rgb(1_2_3)] p-2');
  oneError(html, 'screen.html', 'raw colour rgb(1_2_3) = #010203 (1x)');
  oneError(tsx, 'a.tsx', 'raw colour rgb(1_2_3) = #010203 (1x)');
});

test('oklch() with underscores in an arbitrary value is a raw colour, in a class attribute and in TSX', () => {
  const [html, tsx] = both('border-[oklch(0.7_0.2_30)]');
  oneError(html, 'screen.html', 'raw colour oklch(0.7_0.2_30) (1x)');
  oneError(tsx, 'a.tsx', 'raw colour oklch(0.7_0.2_30) (1x)');
});

// ---------------------------------------------------------------- with an alpha part
test('an alpha part is read: the hex carries it, in both file types', () => {
  for (const [classes, text] of [
    ['text-[hsl(0_100%_50%_/_0.5)]', 'raw colour hsl(0_100%_50%_/_0.5) = #ff000080'],
    ['ring-[rgb(1_2_3/50%)]', 'raw colour rgb(1_2_3/50%) = #01020380'],
    ['border-[oklch(0.7_0.2_30_/_40%)]', 'raw colour oklch(0.7_0.2_30_/_40%)'],
    ['bg-[rgba(1,2,3,0.5)]', 'raw colour rgba(1,2,3,0.5) = #01020380'],
  ]) {
    const [html, tsx] = both(classes);
    oneError(html, 'screen.html', text);
    oneError(tsx, 'a.tsx', text);
  }
});

test('a fully transparent colour in an arbitrary value is the transparent keyword', () => {
  const [html, tsx] = both('bg-[rgb(0_0_0_/_0)] border-[oklch(0.7_0.2_30_/_0%)]');
  assert.deepEqual([html, tsx], [[], []]);
});

// ---------------------------------------------------------------- hex beside an underscore
test('a hex followed by an underscore in an arbitrary value is a raw hex', () => {
  const [html, tsx] = both('shadow-[0_1px_#0a0b0d_inset]');
  oneError(html, 'screen.html', 'raw hex #0a0b0d (1x)');
  oneError(tsx, 'a.tsx', 'raw hex #0a0b0d (1x)');
});

test('a colour function after an underscore, as in a shadow list, is a raw colour', () => {
  const [html, tsx] = both('shadow-[inset_2px_0px_8px_2px_rgba(8,9,10,0.20)]');
  oneError(html, 'screen.html', 'raw colour rgba(8,9,10,0.20) = #08090a33 (1x)');
  oneError(tsx, 'a.tsx', 'raw colour rgba(8,9,10,0.20) = #08090a33 (1x)');
});

// ---------------------------------------------------------------- other places an arbitrary value sits
test('an arbitrary property and a variant-prefixed utility are read the same way', () => {
  const [html, tsx] = both('[color:rgb(4_5_6)] hover:bg-[hsl(120_100%_25%)] md:[--ring:hwb(120_10%_20%)]');
  for (const [f, file] of [[html, 'screen.html'], [tsx, 'a.tsx']]) {
    assert.equal(f.length, 3, JSON.stringify(f));
    assert.ok(f.every((x) => x.level === 'ERROR' && x.file === file));
    for (const text of ['rgb(4_5_6) = #040506', 'hsl(120_100%_25%) = #008000', 'raw colour hwb(120_10%_20%)']) {
      assert.ok(f.some((x) => x.detail.includes(text)), `${text} missing: ${JSON.stringify(f)}`);
    }
  }
});

test('a class string held in a variable, a variant table and an @apply line are read', () => {
  const r = rawColours({
    'screen.html': page('<p>x</p>'),
    'a.tsx': 'const tone = { danger: "text-[hsl(0_100%_50%)]" };\nconst cls = "ring-[rgb(1_2_3)]";\nexport const A = () => <p className={cls}>x</p>;\n',
    'a.css': '.btn { @apply border-[oklch(0.7_0.2_30)]; }\n',
  });
  const where = r.map((x) => `${x.file}:${x.line}:${x.level}`).sort();
  assert.deepEqual(where, ['a.css:1:ERROR', 'a.tsx:1:ERROR', 'a.tsx:2:ERROR'], JSON.stringify(r));
});

test('the finding is on the line the class is written on, and the same value twice is counted once', () => {
  const r = rawColours({ 'screen.html': page('<p>one</p>\n<p>two</p>\n<p class="text-[hsl(0_100%_50%)]">x</p>\n<p class="bg-[hsl(0_100%_50%)]">y</p>') });
  assert.equal(r.length, 1, JSON.stringify(r));
  assert.equal(r[0].line, 9);
  assert.match(r[0].detail, /\(2x\)/);
});

// ---------------------------------------------------------------- what must stay quiet
test('an underscore in an arbitrary value that holds no colour stays quiet', () => {
  const [html, tsx] = both('w-[calc(100%_-_2rem)] content-[\'a_b\'] grid-cols-[repeat(2,minmax(0,1fr))] [&_p]:m-0 snake_case rgb_1_2_3');
  assert.deepEqual([html, tsx], [[], []]);
});

test('a colour function composed from tokens inside an arbitrary value is not a literal', () => {
  const [html, tsx] = both('bg-[hsl(var(--hue)_100%_50%)] text-[rgb(var(--ink))] ring-[oklch(var(--l)_0.2_30)] border-[color:var(--line)]');
  assert.deepEqual([html, tsx], [[], []]);
});

test('a bracketed note with spaces in it is copy, not an arbitrary value', () => {
  const r = rawColours({
    'screen.html': page('<p>x</p>\n<script>showHint("[see #add_item below]");</script>'),
    'a.tsx': 'export const hint = "[see #add_item below]";\n',
  });
  assert.deepEqual(r, []);
});

// Only a utility's value is spaced: a group whose "[" follows a "-", or that opens a class token
// and starts with a property and a colon. Any other group is left as written, so a "#" before an
// underscore in it stays what it was: no hex.
test('a group that is not a utility\'s value is left alone: an unquoted selector, a link, an index, a variant', () => {
  const r = rawColours({
    'screen.html': page('<p class="[&_[data-x=#add_item]]:p-0">x</p>\n<script>const sel = "[data-target=#add_item]";</script>'),
    'a.tsx': 'const sel = "[data-target=#add_item]";\nconst md = "[#bad_idea](https://x.y)";\nconst v = cache[to_rgb(255,0,0)];\nconst use = "use[xlink:show=#add_item]";\n',
    'a.css': '[data-target=#add_item], a[href=#bad_ref], use[xlink:show=#add_item] { margin: 0; }\n',
  });
  assert.deepEqual(r, []);
});

test('a hex before an underscore fires in the value of any utility: the lint does not know which utilities paint', () => {
  const [html, tsx] = both('scroll-mt-[#abc_def]');
  oneError(html, 'screen.html', 'raw hex #abc (1x)');
  oneError(tsx, 'a.tsx', 'raw hex #abc (1x)');
});

test('a value that holds a nested bracket or a quote is read to its own closing bracket', () => {
  for (const [classes, text] of [
    ['shadow-[0_0_0_1px_hsl(0_0%_50%),inset_0_1px_theme(colors.red[500])] p-2', 'raw colour hsl(0_0%_50%) = #808080 (1x)'],
    ["bg-[url('a.png'),hsl(0_100%_50%)] p-2", 'raw colour hsl(0_100%_50%) = #ff0000 (1x)'],
    ['[&_[data-on]]:text-[rgb(1_2_3)]', 'raw colour rgb(1_2_3) = #010203 (1x)'],
  ]) {
    const [html, tsx] = both(classes);
    oneError(html, 'screen.html', text);
    oneError(tsx, 'a.tsx', text);
  }
});

test('a value that never closes before a space is not a value, and the next one is still read', () => {
  const [html, tsx] = both('bg-[hsl(0_0%_0% text-[rgb(1_2_3)]');
  oneError(html, 'screen.html', 'raw colour rgb(1_2_3) = #010203 (1x)');
  oneError(tsx, 'a.tsx', 'raw colour rgb(1_2_3) = #010203 (1x)');
  // A class token holds no space, so a group with one in it is not a value and stays as written.
  assert.deepEqual(both('bg-[center top_#add_item]'), [[], []]);
});

// ---------------------------------------------------------------- class bindings in a page
test('a class binding in a page is read like its class attribute', () => {
  for (const attr of [
    ':class="{\'text-[hsl(0_100%_50%)]\': on}"',
    'x-bind:class="on ? \'text-[hsl(0_100%_50%)]\' : \'\'"',
    'v-bind:class="[\'text-[hsl(0_100%_50%)]\']"',
    'class:list="text-[hsl(0_100%_50%)]"',
    'className="text-[hsl(0_100%_50%)]"',
  ]) {
    oneError(rawColours({ 'screen.html': page(`<p ${attr}>x</p>`) }), 'screen.html', 'raw colour hsl(0_100%_50%) = #ff0000 (1x)');
  }
});

test('a data attribute is not a class, and a class named like a colour is not a colour', () => {
  assert.deepEqual(rawColours({ 'screen.html': page('<p data-class="text-[hsl(0_100%_50%)]" :class="red" class:list="navy">x</p>') }), []);
});

// ---------------------------------------------------------------- time
// One pass with a stack of open brackets, emptied at every space. MEASURED on 200,000 "[" in a row
// and on 100,000 "-[" in a row: under 50 ms each; a reader that scans from each "[" to the end of
// its run took 21.4 s on the first.
test('a long run of opening brackets does not slow the reader down', () => {
  for (const run of ['['.repeat(200_000), '-['.repeat(100_000)]) {
    const started = Date.now();
    const r = rawColours({ 'screen.html': page('<p>x</p>'), 'a.css': `.a { margin: 0; }\n${run}x\n.b { color: hsl(0 100% 50%); }\n` });
    assert.equal(r.length, 1, JSON.stringify(r).slice(0, 300));
    assert.ok(Date.now() - started < 10_000, `lint took ${Date.now() - started} ms`);
  }
});

test('a quoted attribute selector that holds "#" and an underscore is a selector, not a hex', () => {
  const r = rawColours({
    'screen.html': page('<p>x</p>\n<script>const el = document.querySelector(\'[data-target="#add_item"]\');</script>', '<style>[data-target="#add_item"] { margin: 0; }</style>\n'),
    'a.css': '[data-target="#add_item"], [data-ref=\'#bad_ref\'] { margin: 0; }\n',
  });
  assert.deepEqual(r, []);
});
