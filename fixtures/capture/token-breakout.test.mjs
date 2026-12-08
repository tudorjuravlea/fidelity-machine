// capture-figma: a token value that would break out of its declaration in tokens.css is refused
// before anything is written, and so is a family or a value of the wrong shape, a lock name, a
// capture date or a lock path that would end the comment the derived files open with, and a font
// entry that would break out of the @font-face rule a fixture page writes from it.
//   node --test "fixtures/capture/*.test.mjs"
// tokens.css holds colours, shadows and font families as they stand in the lock, and other scripts
// inline that file into a page's <style>. So the writer is the boundary: a value that could end a
// declaration, a rule or the style element, or open markup, is exit 2 naming the token. It is not
// stripped and not skipped. Each case runs the real CLI on a throwaway bundle or a throwaway lock.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', '..', 'scripts', 'capture-figma.mjs');
const BASE = { 'Color/Background': '#F7F6F3', 'Color/Text1': '#1C1B18', 'Spacing/2': 8 };
const ROLE = { 'typography/body/size': '16px', 'typography/body/weight': '400', 'typography/body/line-height': '1.5' };

function files(dir, lockName = 'design-lock.json') {
  const read = (...at) => (existsSync(path.join(dir, ...at)) ? readFileSync(path.join(dir, ...at), 'utf8') : null);
  return {
    lockText: read(lockName), css: read('assets', 'tokens.css'), tailwind: read('assets', 'tailwind.tokens.cjs'), dtcg: read('assets', 'tokens.dtcg.json'),
    assets: existsSync(path.join(dir, 'assets')),
  };
}
// `bundle` is laid over the capture bundle; `then` sees the folder before it is removed.
function capture(variableDefs, bundle = {}, { lockName = 'design-lock.json', then } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'capture-breakout-'));
  try {
    writeFileSync(path.join(dir, 'capture.json'), JSON.stringify({ name: 'acme-banking', variableDefs: { ...BASE, ...variableDefs }, ...bundle }));
    const r = spawnSync(process.execPath, [CLI, '--input', path.join(dir, 'capture.json'), '--out', path.join(dir, lockName)], { encoding: 'utf8' });
    return { status: r.status, said: r.stdout + r.stderr, ...files(dir, lockName), ...(then && r.status === 0 ? { seen: then(dir) } : {}) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
// Re-derive from a lock edited by hand: a lock can hold what no capture would have produced.
function derive(edit) {
  const dir = mkdtempSync(path.join(tmpdir(), 'derive-breakout-'));
  try {
    mkdirSync(path.join(dir, 'assets'));
    const lock = JSON.parse(capture({ 'elevation/raised': '0 1px 2px #000000' }).lockText);
    edit(lock.tokens, lock);
    const before = JSON.stringify(lock, null, 2);
    writeFileSync(path.join(dir, 'design-lock.json'), before);
    writeFileSync(path.join(dir, 'assets', 'tokens.css'), '/* the file as it was */\n');
    const r = spawnSync(process.execPath, [CLI, '--derive', '--lock', path.join(dir, 'design-lock.json')], { encoding: 'utf8' });
    return { status: r.status, said: r.stdout + r.stderr, before, ...files(dir) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// Every value here once reached tokens.css as written. The first five are an evaluator's inputs.
const HOSTILE = [
  ['a font stack whose first quote is dropped', { ...ROLE, 'typography/body/family': '"Inter", system-ui, sans-serif' }, 'tokens.typography.body.family'],
  ['a backslash, which escapes the semicolon that should end the declaration', { 'elevation/bs': '0 0 0 \\' }, 'tokens.elevation.bs'],
  ['a style end tag and a script inside a colour function', { 'color/light/inject': 'rgb(</style><script>alert(1)</script>)' }, 'tokens.colors.light.inject'],
  ['a style end tag and an image as a shadow', { 'elevation/tag': '</style><img src=x onerror=alert(1)>' }, 'tokens.elevation.tag'],
  ['a parenthesis that never closes', { 'elevation/paren': '0 0 rgb(0 0 0' }, 'tokens.elevation.paren'],
  ['a semicolon and a brace that close the rule', { 'elevation/semi': '0 0 0 #000; } body { display: none' }, 'tokens.elevation.semi'],
  // One character each, so that no rule of the check leans on another.
  ['a semicolon', { 'elevation/a': '0 0 0 #000; top: 0' }, 'tokens.elevation.a'],
  ['a closing brace', { 'elevation/b': '0 0 0 #000 } a' }, 'tokens.elevation.b'],
  ['an opening brace', { 'elevation/c': '0 0 0 #000 { a' }, 'tokens.elevation.c'],
  ['a less-than sign', { 'elevation/d': '0 0 0 #000 <b' }, 'tokens.elevation.d'],
  ['a greater-than sign', { 'elevation/e': '0 0 0 #000 > b' }, 'tokens.elevation.e'],
  ['a comment that never closes', { 'elevation/comment': '0 0 0 #000 /* x' }, 'tokens.elevation.comment'],
  ['a line break', { 'elevation/line': '0 0 0 #000\n--x: 1' }, 'tokens.elevation.line'],
  ['a form feed, which CSS reads as a line break', { 'elevation/feed': '0 0 0 #000\f--x: 1' }, 'tokens.elevation.feed'],
  ['a double quote that never closes', { 'elevation/quote': '0 0 0 "' }, 'tokens.elevation.quote'],
  ['a single quote that never closes', { 'elevation/apostrophe': "0 0 0 '" }, 'tokens.elevation.apostrophe'],
  ['a square bracket that never closes', { 'elevation/square': '0 0 0 [' }, 'tokens.elevation.square'],
  ['a parenthesis that closes nothing', { 'elevation/close': '0 0 0 )' }, 'tokens.elevation.close'],
  ['a square bracket that closes nothing', { 'elevation/stray': '0 0 0 ]' }, 'tokens.elevation.stray'],
  ['a carriage return, which CSS reads as a line break', { 'elevation/cr': '0 0 0 #000\r--x: 1' }, 'tokens.elevation.cr'],
  ['a tab', { 'elevation/tab': '0 0 0\t#000' }, 'tokens.elevation.tab'],
  ['the character NUL', { 'elevation/nul': '0 0 0 \u0000 #000' }, 'tokens.elevation.nul'],
  ['the character DEL', { 'elevation/del': '0 0 0 \u007f #000' }, 'tokens.elevation.del'],
  ['a dark colour, checked like a light one', { 'color/dark/inject': 'rgb(0 0 0); } html { display: none' }, 'tokens.colors.dark.inject'],
];

for (const [what, defs, token] of HOSTILE) {
  test(`a captured value is refused, the token named, nothing written: ${what}`, () => {
    const r = capture(defs);
    assert.equal(r.status, 2, r.said);
    assert.ok(r.said.includes(token), `the token is not named: ${r.said}`);
    assert.match(r.said, /break out/);
    assert.equal(r.lockText, null, 'a lock was written');
    assert.equal(r.css, null, 'tokens.css was written');
    assert.equal(r.assets, false, 'the assets folder was made');
  });
}

test('values that are one safe declaration are written as they stand', () => {
  const r = capture({
    ...ROLE, 'typography/body/family': "O'Brien Sans",
    'elevation/raised': '0 1px 2px rgba(0, 0, 0, 0.06), inset 0 0 0 1px #ffffff',
    'color/light/veil': 'rgb(0 0 0 / 50%)',
  });
  assert.equal(r.status, 0, r.said);
  assert.ok(r.css.includes('  --shadow-raised: 0 1px 2px rgba(0, 0, 0, 0.06), inset 0 0 0 1px #ffffff;'));
  assert.ok(r.css.includes('  --veil: rgb(0 0 0 / 50%);'));
  assert.ok(r.css.includes('  --font-body-family: "O\'Brien Sans";'), 'an apostrophe inside the quoted name is not an open string');
});

test('--derive refuses a lock edited by hand to hold such a value, and leaves the lock and the files as they were', () => {
  for (const [token, edit] of [
    ['tokens.elevation.raised', (t) => { t.elevation.raised = '0 0 0 #000; } body { display: none; } .x {'; }],
    ['tokens.colors.light.background', (t) => { t.colors.light.background = '#fff</style><script>alert(1)</script>'; }],
    ['tokens.radii.card', (t) => { t.radii = { card: '4px; } body { display: none; } .x { top: 0' }; }],
    ['tokens.typography.body.family', (t) => { t.typography = { body: { family: 'Inter", serif; } body { display: none', sizePx: 16, weight: 400, lineHeight: 1.5 } }; }],
    ['tokens.typography.body.weight', (t) => { t.typography = { body: { family: 'Inter', sizePx: 16, weight: '400; } body { display: none', lineHeight: 1.5 } }; }],
    ['tokens.spacing', (t) => { t.spacing = [8, '9; } body { display: none; } .x { top: 0']; }],
    ['tokens.colors.light', (t) => { t.colors.light['x: red; } body { display: none; } .y'] = '#000000'; }],
    ['tokens.colors.dark', (t) => { t.colors.dark = { 'x: red; } body { display: none; } .y': '#000000' }; }],
    ['tokens.radii', (t) => { t.radii = { 'card: 0; } body { display: none; } .y': 4 }; }],
    ['tokens.elevation', (t) => { t.elevation = { 'x: none; } body { display: none; } .y': '0 0 #000' }; }],
  ]) {
    const r = derive(edit);
    assert.equal(r.status, 2, `${token}: ${r.said}`);
    assert.ok(r.said.includes(token), `${token} is not named: ${r.said}`);
    assert.equal(r.lockText, r.before, `${token}: the lock was rewritten`);
    assert.equal(r.css, '/* the file as it was */\n', `${token}: tokens.css was rewritten`);
  }
});

test('--derive still writes a lock that holds a quoted font stack and layered shadows', () => {
  const r = derive((t) => {
    t.typography = { body: { family: '"Inter", "Helvetica Neue", sans-serif', sizePx: 16, weight: 400, lineHeight: 1.5 } };
    t.elevation.raised = '0 0 0 1px rgba(0,0,0,0.06), 0 1px 2px -1px rgba(0,0,0,0.06)';
  });
  assert.equal(r.status, 0, r.said);
  assert.ok(r.css.includes('  --font-body-family: "Inter", "Helvetica Neue", sans-serif;'));
  assert.ok(r.css.includes('  --shadow-raised: 0 0 0 1px rgba(0,0,0,0.06), 0 1px 2px -1px rgba(0,0,0,0.06);'));
});

test('the golden lock and the motion lock, which ships its derived files, still derive: the same bytes for the one that can be compared', () => {
  for (const fixture of ['golden', 'motion']) {
    const from = path.join(HERE, '..', fixture);
    const dir = mkdtempSync(path.join(tmpdir(), 'derive-breakout-shipped-'));
    try {
      writeFileSync(path.join(dir, 'design-lock.json'), readFileSync(path.join(from, 'design-lock.json')));
      const r = spawnSync(process.execPath, [CLI, '--derive', '--lock', path.join(dir, 'design-lock.json')], { encoding: 'utf8' });
      assert.equal(r.status, 0, `${fixture}: ${r.stdout}${r.stderr}`);
      const css = readFileSync(path.join(dir, 'assets', 'tokens.css'), 'utf8');
      assert.match(css, /^:root \{$/m);
      if (existsSync(path.join(from, 'assets', 'tokens.css'))) assert.equal(css, readFileSync(path.join(from, 'assets', 'tokens.css'), 'utf8'), `${fixture}: tokens.css changed`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

// ---------------------------------------------------------------- shape

const BODY = { family: 'Inter', sizePx: 16, weight: 400, lineHeight: 1.5 };
const END = '; } </style><script>document.title="ran"</script><style> :root{';
// A lock edited by hand can hold a family or a value of a shape no capture writes. What the
// writer of tokens.css would walk is what is refused: [the token named, the edit].
const WRONG = [
  ['tokens.colors.light', (t) => { t.colors.light = ['#fff' + END]; }],
  ['tokens.colors.dark', (t) => { t.colors.dark = ['#000' + END]; }],
  ['tokens.colors', (t) => { t.colors = 'red'; }],
  ['tokens.elevation', (t) => { t.elevation = ['0 0 #000; } X{']; }],
  ['tokens.elevation', (t) => { t.elevation = '0 0 }'; }],
  ['tokens.radii', (t) => { t.radii = [4]; }],
  ['tokens.typography', (t) => { t.typography = [BODY]; }],
  ['tokens.typography.body', (t) => { t.typography = { body: null }; }],
  ['tokens.typography.body', (t) => { t.typography = { body: [BODY] }; }],
  ['tokens.spacing', (t) => { t.spacing = { a: 8 }; }],
  ['tokens.spacing[1]', (t) => { t.spacing = [8, [16]]; }],
  ['tokens.spacing[1]', (t) => { t.spacing = [8, null]; }],
  ['tokens.colors.light.background', (t) => { t.colors.light.background = ['#fff' + END]; }],
  ['tokens.colors.light.background', (t) => { t.colors.light.background = { toString: 1 }; }],
  ['tokens.colors.light.background', (t) => { t.colors.light.background = 5; }],
  ['tokens.colors.light.background', (t) => { t.colors.light.background = null; }],
  ['tokens.colors.dark.background', (t) => { t.colors.dark = { background: ['#000'] }; }],
  ['tokens.elevation.raised', (t) => { t.elevation.raised = ['0 0 #000']; }],
  ['tokens.radii.card', (t) => { t.radii = { card: [4] }; }],
  ['tokens.radii.card', (t) => { t.radii = { card: '4' }; }],
  ['tokens.typography.body.family', (t) => { t.typography = { body: { ...BODY, family: ['Inter'] } }; }],
  ['tokens.typography.body.family', (t) => { t.typography = { body: { ...BODY, family: undefined } }; }],
  ['tokens.typography.body.sizePx', (t) => { t.typography = { body: { ...BODY, sizePx: ['16'] } }; }],
  ['tokens.typography.body.weight', (t) => { t.typography = { body: { ...BODY, weight: true } }; }],
  ['tokens.typography.body.lineHeight', (t) => { t.typography = { body: { ...BODY, lineHeight: null } }; }],
  ['tokens.typography.body.letterSpacingEm', (t) => { t.typography = { body: { ...BODY, letterSpacingEm: [0] } }; }],
];
test('--derive refuses a family or a value that is not of the shape a lock holds, names it, and leaves the lock and the files as they were', () => {
  for (const [token, edit] of WRONG) {
    const r = derive(edit);
    assert.equal(r.status, 2, `${token}: ${r.said}`);
    assert.ok(r.said.includes(`capture-figma: ${token} is `), `${token} is not named: ${r.said}`);
    assert.doesNotMatch(r.said, /\n\s+at /, `${token}: a stack trace`);
    assert.equal(r.lockText, r.before, `${token}: the lock was rewritten`);
    assert.equal(r.css, '/* the file as it was */\n', `${token}: tokens.css was rewritten`);
    assert.equal(r.tailwind, null, `${token}: tailwind.tokens.cjs was written`);
  }
});

test('--derive refuses the name of a role and each number of a role that would break out', () => {
  for (const [token, edit] of [
    ['tokens.typography', (t) => { t.typography = { 'body: 0; } html { display: none; } .x { --y': BODY }; }],
    ['tokens.typography.body.sizePx', (t) => { t.typography = { body: { ...BODY, sizePx: '16px; } html { display: none' } }; }],
    ['tokens.typography.body.lineHeight', (t) => { t.typography = { body: { ...BODY, lineHeight: '1.5; } html { display: none' } }; }],
    ['tokens.typography.body.letterSpacingEm', (t) => { t.typography = { body: { ...BODY, letterSpacingEm: '0; } html { display: none' } }; }],
  ]) {
    const r = derive(edit);
    assert.equal(r.status, 2, `${token}: ${r.said}`);
    assert.ok(r.said.includes(`capture-figma: ${token} `), `${token} is not named: ${r.said}`);
    assert.equal(r.lockText, r.before, `${token}: the lock was rewritten`);
    assert.equal(r.css, '/* the file as it was */\n', `${token}: tokens.css was rewritten`);
  }
});

test('a lock with no radii, no typography, no elevation and no dark scheme still derives', () => {
  const r = derive((t) => { delete t.radii; delete t.typography; delete t.elevation; delete t.colors.dark; t.spacing = []; });
  assert.equal(r.status, 0, r.said);
  assert.match(r.css, /^:root \{$/m);
});

test('a lock with no capture date still derives, as it did', () => {
  const r = derive((t, lock) => { delete lock.meta.capturedAt; });
  assert.equal(r.status, 0, r.said);
  assert.ok(r.css.startsWith('/* tokens.css — DERIVED from ../design-lock.json ("acme-banking", captured undefined)\n'));
});

// ---------------------------------------------------------------- the comment the derived files open with

// tokens.css and tailwind.tokens.cjs open with a comment that holds the path of the lock, its name
// and its capture date. A comment that is ended there is CSS in the one and JavaScript in the other.
const HEADER = [
  ['a comment end and a statement', 'x */ console.log("RAN-FROM-HEADER"); /*'],
  ['a style end tag', 'x</style><script>alert(1)</script>'],
  ['a less-than sign', 'a < b'],
  ['a line feed', 'x\ny'],
  ['a carriage return', 'x\ry'],
  ['a line separator', 'x\u2028y'],
  ['a paragraph separator', 'x\u2029y'],
  ['a tab', 'x\ty'],
  ['the character DEL', 'x\u007fy'],
];
for (const [what, text] of HEADER) {
  test(`a lock name and a capture date are refused, and none of the three derived files is written: ${what}`, () => {
    for (const [field, bundle] of [['name', { name: text }], ['capture date', { capturedAt: text }]]) {
      const r = capture({}, bundle);
      assert.equal(r.status, 2, `${field}: ${r.said}`);
      assert.ok(r.said.includes(`capture-figma: the ${field} of the lock `), `the ${field} is not named: ${r.said}`);
      assert.equal(r.lockText, null, `${field}: a lock was written`);
      assert.equal(r.css, null, `${field}: tokens.css was written`);
      assert.equal(r.tailwind, null, `${field}: tailwind.tokens.cjs was written`);
      assert.equal(r.dtcg, null, `${field}: tokens.dtcg.json was written`);
      assert.equal(r.assets, false, `${field}: the assets folder was made`);
    }
  });
}

test('--derive refuses a lock whose name or capture date would end the comment, whatever type it is, and leaves the lock and the files as they were', () => {
  for (const [field, edit] of [
    ['name', (t, lock) => { lock.meta.name = 'x */ console.log("RAN-FROM-HEADER"); /*'; }],
    ['name', (t, lock) => { lock.meta.name = ['x */ console.log("RAN-FROM-HEADER"); /*']; }],
    ['capture date', (t, lock) => { lock.meta.capturedAt = '2026-01-01 */ console.log("RAN-FROM-HEADER"); /*'; }],
    ['capture date', (t, lock) => { lock.meta.capturedAt = ['*/ x']; }],
    ['name', (t, lock) => { lock.meta.name = { toString: 1 }; }],
    ['capture date', (t, lock) => { lock.meta.capturedAt = { a: 1 }; }],
    ['capture date', (t, lock) => { lock.meta.capturedAt = null; }],
  ]) {
    const r = derive(edit);
    assert.equal(r.status, 2, `${field}: ${r.said}`);
    assert.ok(r.said.includes(`capture-figma: the ${field} of the lock `), `the ${field} is not named: ${r.said}`);
    assert.equal(r.lockText, r.before, `${field}: the lock was rewritten`);
    assert.equal(r.css, '/* the file as it was */\n', `${field}: tokens.css was rewritten`);
    assert.equal(r.tailwind, null, `${field}: tailwind.tokens.cjs was written`);
    assert.equal(r.dtcg, null, `${field}: tokens.dtcg.json was written`);
  }
});

test('a lock file whose own name would end the comment is refused: its path is in the comment too', () => {
  const r = capture({}, {}, { lockName: 'design<lock.json' });
  assert.equal(r.status, 2, r.said);
  assert.ok(r.said.includes('capture-figma: the path of the lock '), r.said);
  assert.equal(r.lockText, null, 'a lock was written');
  assert.equal(r.assets, false, 'the assets folder was made');
});

test('a name that holds quotes, a backslash, a star and a slash is written into all three files, and each is still what it was', () => {
  const name = 'Acme "Bank" & Co\'s \\ 2 * / x';
  const r = capture({}, { name, capturedAt: '2026-01-01' }, {
    then: (dir) => createRequire(import.meta.url)(path.join(dir, 'assets', 'tailwind.tokens.cjs')),
  });
  assert.equal(r.status, 0, r.said);
  assert.equal(r.css.slice(0, r.css.indexOf('*/')).split('\n').length, 3, 'tokens.css: the comment at the top ends where it always did, on its third line');
  assert.ok(r.css.startsWith(`/* tokens.css — DERIVED from ../design-lock.json ("${name}", captured 2026-01-01)\n`));
  assert.ok(r.tailwind.startsWith(`/* tailwind.tokens.cjs — DERIVED from ../design-lock.json ("${name}", captured 2026-01-01)\n`));
  assert.equal(r.seen.colors.background, 'var(--background)', 'tailwind.tokens.cjs still loads as a module');
  assert.ok(JSON.parse(r.dtcg).$description.startsWith(`DERIVED from ../design-lock.json ("${name}", captured 2026-01-01) by `), 'tokens.dtcg.json is still JSON, the name in it whole');
});

// ---------------------------------------------------------------- fonts

// A fixture page writes an @font-face rule from every entry of the lock's fonts, into the same
// style element as tokens.css: the family in quotes, each file in a url(), each weight as it stands.
const FONT = { family: 'Inter', files: ['fonts/Inter-Regular.woff2'], weights: [400], fontChecks: ['400 16px "Inter"'] };
const FONTS = [
  ['fonts[0].family', [{ ...FONT, family: 'A";}</style><script>alert(1)</script>' }]],
  ['fonts[0].family', [{ ...FONT, family: 'A" ' }]],
  ['fonts[0].family', [{ ...FONT, family: 'A\\' }]],
  ['fonts[0].family', [{ ...FONT, family: ['A'] }]],
  ['fonts[1].files[1]', [FONT, { ...FONT, files: ['fonts/a.woff2', 'fonts/b.woff2"); } </style><b>'] }]],
  ['fonts[0].files[0]', [{ ...FONT, files: ['fonts/a.woff2\n'] }]],
  ['fonts[0].files[0]', [{ ...FONT, files: [{ a: 1 }] }]],
  ['fonts[0].files', [{ ...FONT, files: 'fonts/a.woff2' }]],
  ['fonts[0].weights[0]', [{ ...FONT, weights: ['400; } html { display: none'] }]],
  ['fonts[0].weights[0]', [{ ...FONT, weights: [[400]] }]],
  ['fonts[0].weights', [{ ...FONT, weights: '400' }]],
  ['fonts[0]', ['Inter']],
];
test('a font entry that would break out of the @font-face rule written from it, or is not of the shape a lock holds, is refused on a capture', () => {
  for (const [at, fonts] of FONTS) {
    const r = capture({}, { fonts });
    assert.equal(r.status, 2, `${at}: ${r.said}`);
    assert.ok(r.said.includes(`capture-figma: ${at} `), `${at} is not named: ${r.said}`);
    assert.equal(r.lockText, null, `${at}: a lock was written`);
    assert.equal(r.assets, false, `${at}: the assets folder was made`);
  }
});
test('--derive refuses such a font entry in a lock edited by hand, and a fonts that is no list', () => {
  for (const [at, fonts] of [...FONTS, ['fonts', { 0: FONT }], ['fonts', 'Inter']]) {
    const r = derive((t, lock) => { lock.fonts = fonts; });
    assert.equal(r.status, 2, `${at}: ${r.said}`);
    assert.ok(r.said.includes(`capture-figma: ${at} `), `${at} is not named: ${r.said}`);
    assert.equal(r.lockText, r.before, `${at}: the lock was rewritten`);
    assert.equal(r.css, '/* the file as it was */\n', `${at}: tokens.css was rewritten`);
  }
});
test('a font whose family holds an apostrophe and whose file holds spaces and parentheses is written as it stands', () => {
  const fonts = [{ family: "O'Brien Sans", files: ['fonts/OBrien Sans (1).woff2', 'fonts/OBrien-Bold).woff2'], weights: [400, 700], fontChecks: [] }, { family: 'Mono', files: [], fontChecks: [] }];
  const r = capture({}, { fonts });
  assert.equal(r.status, 0, r.said);
  assert.deepEqual(JSON.parse(r.lockText).fonts, fonts);
});
