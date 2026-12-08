// Where `motion.mjs check` calls the reading-time and picture-fit judges (CONTRACT.md §Invocation contract).
// The judges are proved on plain data in reading-time.test.mjs and picture-fit.test.mjs; this file proves the
// script hands them the right things: every frame, the piece's frame rate, every rest pose, the list of
// pictures that did not decode, the counts of what it did not judge, and nothing drawn before the determinism
// gate. Each piece is checked once, all at the same time, and the tests read the gates' own JSON. Three pieces
// are made here, in folders this file writes beside the fixtures and removes: the stretched-picture fixture with
// the picture swapped for ones the gate counts and does not judge, the same fixture with a frame hook that throws
// after 0.2 s, and the short-line fixture read through the MOTION_READING_CAP seam.
//   node --test "fixtures/motion/*.test.mjs"
// Needs the pinned Chromium (npx playwright install chromium), like motion.mjs itself.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, '..', '..', 'scripts', 'motion.mjs');
const LOCK = path.join(HERE, 'design-lock.json');
const UNCOUNTED = `tmp-${process.pid}-uncounted`, THROWS = `tmp-${process.pid}-throws`, CAPPED = 'reading-time-short-line capped', FRACTION = 'reading-time-short-line fraction';
const IDS = ['golden-film', 'golden-deck', 'golden-devices', 'reading-time-short-line', 'reading-time-untimed-text', 'pictures-missing-image', 'pictures-stretched', 'pictures-cropped', 'determinism-one-shot-transition', UNCOUNTED, THROWS];

// A piece made from the stretched-picture fixture: `html` and `js` each take the file's text and return it changed.
const PIECES = path.join(HERE, 'motion');
const edit = (text, find, replace) => { assert.equal(text.split(find).length, 2, `the fixture no longer has exactly one "${find}"`); return text.replace(find, replace); };
function derive(id, { html = (t) => t, js = (t) => t }) {
  const dir = path.join(PIECES, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html(fs.readFileSync(path.join(PIECES, 'pictures-stretched', 'index.html'), 'utf8')));
  fs.writeFileSync(path.join(dir, 'piece.js'), js(fs.readFileSync(path.join(PIECES, 'pictures-stretched', 'piece.js'), 'utf8')));
}
// A run that was killed leaves its folders behind (git ignores them). The next run removes every tmp-<pid>-*
// folder whose process is gone, and leaves one that is still running alone.
function sweep() {
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  for (const name of fs.readdirSync(PIECES)) {
    const pid = /^tmp-(\d+)-/.exec(name)?.[1];
    if (pid && !alive(Number(pid))) fs.rmSync(path.join(PIECES, name), { recursive: true, force: true });
  }
}
const SHOT = '<img class="shot" src="../../assets/prototype-clip/0000.jpg" alt="A frame of the prototype clip" width="120" height="60">';
const DOT = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';   // one pixel
const NOT_JUDGED = [
  '<img src="../../assets/prototype-clip/0000.jpg" alt="Whole" width="39" height="84">',                                        // measured, fine
  `<img src="${DOT}" alt="A rule" width="120" height="2">`,                                                                       // a tiny source
  '<img src="../../assets/prototype-clip/0000.jpg" alt="Tilted" width="39" height="84" style="transform: rotateY(40deg)">',     // under a transform in depth
  '<img src="../../assets/prototype-clip/0000.jpg" alt="Never shown" width="39" height="84" hidden>',                           // on screen at no rest pose
  '<video width="39" height="84"></video>',
].join('');

const run = (id, env = {}) => new Promise((resolve) => {
  const child = spawn(process.execPath, [SCRIPT, 'check', '--lock', LOCK, '--id', id.split(' ')[0], '--json'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
  let out = '', err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  child.on('close', (code) => {
    const lines = out.trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    resolve({ code, err, summary: lines.find((l) => l.type === 'summary') ?? null, gates: Object.fromEntries(lines.filter((l) => l.type === 'gate').map((g) => [g.name, g])) });
  });
});

const checked = {};
before(async () => {
  sweep();
  derive(UNCOUNTED, { html: (t) => edit(t, SHOT, NOT_JUDGED) });
  derive(THROWS, { js: (t) => edit(t, '  scenes: [', "  frame(t) { if (t > 0.2) throw new Error('this piece cannot be drawn past its first frames'); },\n  scenes: [") });
  const all = await Promise.all([...IDS.map((id) => run(id)), run(CAPPED, { MOTION_READING_CAP: '207' }), run(FRACTION, { MOTION_READING_CAP: '206.5' })]);
  [...IDS, CAPPED, FRACTION].forEach((id, i) => { checked[id] = all[i]; });
  for (const id of [...IDS, CAPPED, FRACTION]) assert.ok(checked[id].summary, `${id}: check printed no summary (exit ${checked[id].code}): ${checked[id].err.slice(0, 300)}`);
});
after(() => { for (const id of [UNCOUNTED, THROWS]) fs.rmSync(path.join(PIECES, id), { recursive: true, force: true }); });
const gateOf = (id, name) => checked[id].gates[name];

// ---- reading-time ------------------------------------------------------------------------------------------------

test('reading-time reads the text of every frame of a film, at the piece\'s frame rate', () => {
  const g = gateOf('golden-film', 'reading-time');
  assert.equal(g.result, 'pass', g.detail);
  assert.equal(g.data.coverage.samples, 506, 'the golden film is 506 frames');
  assert.equal(g.data.coverage.stride, 1);
  assert.equal(g.data.coverage.fps, 30);
  assert.ok(g.data.texts >= 20, `${g.data.texts} texts`);
  assert.match(g.detail, /\(limit: /);
  assert.ok(g.data.counting > 0, 'the golden film counts a number up: the values it passed are in the data');
  assert.match(g.detail, new RegExp(`${g.data.counting} value\\(s\\) a number counted through`));
});

test('reading-time: the line ends with what the gate cannot see, item by item, and the data carries the same sentence', () => {
  const g = gateOf('golden-film', 'reading-time');
  assert.ok(g.detail.endsWith(`(limit: ${g.data.limit})`), g.detail);
  for (const item of [/inside a picture, a canvas, a video or an inline svg/, /in a form field or a shadow tree/, /written by CSS content/, /painted over a text is not seen/, /written without spaces counts as one word/]) {
    assert.match(g.data.limit, item);
  }
});

test('reading-time: a text that could not be timed is in the data, with why', () => {
  const g = gateOf('reading-time-untimed-text', 'reading-time');
  assert.equal(g.result, 'SKIP', g.detail);
  assert.deepEqual(g.data.unjudged.map((u) => u.why), ['never-whole']);
});

test('reading-time: past the cap the film is sampled, the judge is told the stride, and the line says what that costs', () => {
  const whole = gateOf('reading-time-short-line', 'reading-time'), g = gateOf(CAPPED, 'reading-time');
  assert.equal(whole.data.coverage.stride, 1);
  assert.equal(g.data.coverage.stride, 2, '413 frames over a cap of 207');
  assert.equal(g.data.coverage.samples, 207);
  assert.equal(g.result, 'WARN', g.detail);
  assert.match(g.detail, /sampled 207 frame\(s\) every 2 /);
  assert.match(g.detail, /a text shown only between two samples is not seen/);
  assert.match(g.detail, /MOTION_READING_CAP=207/, 'a line read through the seam names it');
  assert.doesNotMatch(whole.detail, /MOTION_READING_CAP/);
  const fraction = gateOf(FRACTION, 'reading-time');
  assert.equal(fraction.data.coverage.stride, 1, 'the seam takes a positive whole number; 206.5 is not one, so the gate keeps its own cap');
  assert.equal(fraction.detail, whole.detail, 'and a value it refuses changes nothing and is not named');
  assert.deepEqual(g.data.short.map((s) => s.words), [8, 7]);
  g.data.short.forEach((s, i) => assert.ok(Math.abs(s.shownS - whole.data.short[i].shownS) <= 2 / 30 + 1e-9, 'a time read every other frame is within one sample of the time read on every frame'));
});

test('reading-time passes on the device golden too, and is not judged for the deck', () => {
  assert.equal(gateOf('golden-devices', 'reading-time').result, 'pass', gateOf('golden-devices', 'reading-time').detail);
  const deck = gateOf('golden-deck', 'reading-time');
  assert.equal(deck.result, 'SKIP');
  assert.match(deck.detail, /not judged for a deck/);
  assert.deepEqual(deck.data, {}, 'and nothing of it is read: no coverage, no texts, no limit to state');
  assert.doesNotMatch(deck.detail, /limit:/);
});

test('reading-time hands the judge\'s verdict on: the short lines warn, with their words and times in the data', () => {
  const g = gateOf('reading-time-short-line', 'reading-time');
  assert.equal(g.result, 'WARN', g.detail);
  assert.deepEqual(g.data.short.map((s) => s.words), [8, 7]);
  assert.ok(g.data.short.every((s) => s.shownS < s.needS));
  assert.equal(checked['reading-time-short-line'].code, 0, 'a warning does not change the exit');
});

// ---- pictures ----------------------------------------------------------------------------------------------------

test('pictures: the goldens pass, and the device golden\'s declared crop is counted', () => {
  for (const id of ['golden-film', 'golden-deck', 'golden-devices']) assert.equal(gateOf(id, 'pictures').result, 'pass', `${id}: ${gateOf(id, 'pictures').detail}`);
  const g = gateOf('golden-devices', 'pictures');
  assert.equal(g.data.declared, 1);
  assert.ok(g.data.measured >= 3, `${g.data.measured} measured`);
  assert.match(g.detail, /1 crop\(s\) declared with data-crop/);
});

test('pictures: a picture in the middle scene is found, so every rest pose is drawn and measured', () => {
  const g = gateOf('pictures-cropped', 'pictures');
  assert.equal(g.result, 'WARN', g.detail);
  assert.equal(g.data.cropped.length, 1);
  assert.match(g.data.cropped[0].where, /^ask rest/);
  assert.equal(gateOf('pictures-cropped', 'layout').result, 'pass', 'and the layout audit of that scene is not disturbed');
});

test('pictures: a stretched picture fails the check, and so does one that did not decode', () => {
  const s = gateOf('pictures-stretched', 'pictures');
  assert.equal(s.result, 'FAIL', s.detail);
  assert.equal(s.data.stretched.length, 1);
  assert.equal(checked['pictures-stretched'].code, 1);
  const m = gateOf('pictures-missing-image', 'pictures');
  assert.equal(m.result, 'FAIL', m.detail);
  assert.equal(m.data.missing.length, 1);
  assert.match(m.detail, /did not decode/);
});

test('pictures: what is on the page and not judged is counted, on the line and in the data', () => {
  const g = gateOf(UNCOUNTED, 'pictures');
  assert.equal(g.result, 'pass', g.detail);
  assert.deepEqual([g.data.measured, g.data.plain, g.data.depth, g.data.unseen, g.data.videos], [2, 1, 1, 1, 1]);
  assert.match(g.detail, /2 picture\(s\) measured at 3 rest pose\(s\)/);
  assert.match(g.detail, /1 picture\(s\) of 4 px or less a side: not judged/);
  assert.match(g.detail, /1 picture\(s\) under a transform in depth/);
  assert.match(g.detail, /1 picture element\(s\) on screen at no rest pose: not measured/);
  assert.match(g.detail, /1 <video> element\(s\): not measured/);
  assert.ok(g.detail.endsWith(`(limit: ${g.data.limit})`), g.detail);
  const quiet = gateOf('golden-film', 'pictures').data;
  assert.deepEqual([quiet.plain, quiet.depth, quiet.unseen, quiet.videos], [0, 0, 0, 0]);
});

test('pictures: when the rest poses cannot be drawn the fit is not judged, and the line says which gate the piece threw in', () => {
  assert.equal(gateOf(THROWS, 'determinism').result, 'FAIL', gateOf(THROWS, 'determinism').detail);
  const g = gateOf(THROWS, 'pictures');
  assert.equal(g.result, 'SKIP', g.detail);
  assert.match(g.detail, /every <img> decoded · fit not measured: the piece threw during determinism$/);
  assert.deepEqual([g.data.measured, g.data.stretched], [null, []], 'a picture that would be stretched is not called so by a pose nobody drew');
});

// ---- the gate before them ----------------------------------------------------------------------------------------

test('nothing is drawn before the determinism gate: a transition that runs once, from the first draw, is still caught', () => {
  const g = gateOf('determinism-one-shot-transition', 'determinism');
  assert.equal(g.result, 'FAIL', g.detail);
  assert.equal(gateOf('golden-film', 'determinism').result, 'pass');
});

// ---- the folders this file writes ------------------------------------------------------------------------------------

test('a folder a killed run left behind is removed by the next run; one whose run is alive is left', () => {
  const stale = path.join(PIECES, 'tmp-999999999-left-behind');
  fs.mkdirSync(stale, { recursive: true });
  fs.writeFileSync(path.join(stale, 'index.html'), '');
  try {
    sweep();
    assert.equal(fs.existsSync(stale), false, 'no process 999999999: swept');
    assert.equal(fs.existsSync(path.join(PIECES, UNCOUNTED)), true, 'this run is alive: kept');
  } finally {
    fs.rmSync(stale, { recursive: true, force: true });
  }
  const ignored = fs.readFileSync(path.join(HERE, '.gitignore'), 'utf8').split('\n');
  assert.ok(ignored.includes('motion/tmp-*/'), 'and git ignores them (the .gitignore beside this file), so a leftover is never committed');
});

// ---- the self-test's pins ------------------------------------------------------------------------------------------

test('self-test: a piece expected to pass fails its row when a gate it pins reads otherwise', () => {
  const manifest = path.join(HERE, `.pins-${process.pid}.json`);
  const piece = (gates) => ({ lock: 'design-lock.json', pieces: [{ id: 'golden-deck', kind: 'deck', expect: 'pass', gates }] });
  const selfTest = (gates) => {
    fs.writeFileSync(manifest, JSON.stringify(piece(gates)));
    return spawnSync(process.execPath, [SCRIPT, '--self-test', '--manifest', manifest], { encoding: 'utf8' });
  };
  try {
    const wrong = selfTest({ 'reading-time': 'pass' });
    assert.equal(wrong.status, 1, wrong.stdout + wrong.stderr);
    assert.match(wrong.stdout, /reading-time was SKIP, pinned to pass/);
    const right = selfTest({ 'reading-time': 'SKIP', pictures: 'pass' });
    assert.equal(right.status, 0, right.stdout + right.stderr);
    const bad = selfTest({ pictures: 'fine' });
    assert.equal(bad.status, 2, 'a pin that is not a gate result is a set-up error');
  } finally {
    fs.rmSync(manifest, { force: true });
  }
});
