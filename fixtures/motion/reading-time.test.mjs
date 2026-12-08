// The reading-time gate of `motion.mjs check` (CONTRACT.md §Invocation contract): a text shown for less
// time than its words need. The rule is the reference's (references/motion-media.md §3): reading costs
// about 0.3 s a word on top of a line's arrival time. Two halves, proved apart:
//   analyseReading   on synthetic recordings, so each rule is proved alone;
//   recordText       on real pages in the pinned Chromium, so what counts as a text block is what the
//                    browser laid out.
//   node --test "fixtures/motion/*.test.mjs"
// Needs the pinned Chromium (npx playwright install chromium), like motion.mjs itself.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import * as core from '../../scripts/continuity-core.mjs';

const { SECONDS_PER_WORD, analyseReading, recordText, wordsOf, readingVerdict } = core;

const FPS = 30;
// items: [id, text, alpha, x, y, w, h, cut] — cut 0 whole, 1 cut by a window, 2 cut by the frame
const item = (id, text, { alpha = 1, x = 100, y = 100, w = 300, h = 40, cut = 0 } = {}) => [id, text, alpha, x, y, w, h, cut];
const frames = (n, at, { stride = 1 } = {}) => Array.from({ length: n }, (_, f) => ({ t: (f * stride) / FPS, scene: f < n / 2 ? 'one' : 'two', items: at(f) }));
const read = (n, at, opts = {}) => analyseReading(frames(n, at, opts), { fps: FPS, stride: opts.stride ?? 1 });
const TWELVE = 'one two three four five six seven eight nine ten eleven twelve';
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.011, `${what}: ${a} is not ${b}`);

// ---- a sampled film against the same film on every frame -------------------------------------------------------

// A three-word text (needs 0.90 s) fades in over `fade` frames on a curve, holds, and is cut; a second text is
// up the whole time. Read on every frame and on every other frame.
function fadeAndCut({ start, fade, hold, ease }) {
  const text = 'alpha bravo charlie';
  const op = (n) => (n < start ? 0 : n < start + fade ? 1 - (1 - (n - start) / fade) ** ease : n < start + fade + hold ? 1 : 0);
  const at = (n) => [item(1, TWELVE), ...(op(n) > 0 ? [item(2, text, { alpha: op(n), y: 300 })] : [])];
  const all = Array.from({ length: 360 }, (_, n) => ({ t: n / FPS, scene: 'one', items: at(n) }));
  const every = analyseReading(all, { fps: FPS, stride: 1 }), sampled = analyseReading(all.filter((_, n) => n % 2 === 0), { fps: FPS, stride: 2 });
  const has = (list) => list.some((s) => s.text === text);
  return { every, sampled, shortEvery: has(every.short), shortSampled: has(sampled.short), unjudgedSampled: has(sampled.unjudged) };
}

test('a sampled time is one sample loose either way, so one sample is taken off it before it is called enough: a text short on every frame is never fine when sampled', () => {
  // the shape that crossed: at rest for 0.87 s on every frame, 0.90 s on every other
  const one = fadeAndCut({ start: 20, fade: 8, hold: 25, ease: 3 });
  assert.equal(one.shortEvery, true);
  near(one.every.short[0].shownS, 0.87, 'on every frame');
  assert.deepEqual([one.shortSampled, one.unjudgedSampled], [false, true], 'sampled: too close to tell, and said so');
  assert.equal(one.sampled.unjudged[0].why, 'too-coarse');
  assert.equal(readingVerdict('film', one.sampled).result, 'SKIP');
  assert.match(readingVerdict('film', one.sampled).detail, /alpha bravo charlie/);
  // and every shape around it: short on every frame is short or unjudged when sampled; fine on every frame is never short
  let tried = 0;
  for (let start = 20; start < 24; start++) for (let fade = 2; fade <= 14; fade++) for (let hold = 10; hold <= 34; hold++) for (const ease of [1, 2, 3]) {
    const r = fadeAndCut({ start, fade, hold, ease });
    tried++;
    if (r.shortEvery) assert.ok(r.shortSampled || r.unjudgedSampled, `short on every frame, passed over when sampled: ${JSON.stringify({ start, fade, hold, ease })}`);
    else assert.equal(r.shortSampled, false, `fine on every frame, short when sampled: ${JSON.stringify({ start, fade, hold, ease })}`);
  }
  assert.equal(tried, 3900);
});

test('on every frame nothing is taken off: exactly enough time is enough', () => {
  const r = read(200, (f) => [item(1, TWELVE), ...(f >= 50 && f < 50 + 27 ? [item(2, 'alpha bravo charlie', { y: 300 })] : [])]);
  assert.deepEqual([r.short, r.unjudged], [[], []]);
});

// ---- the rule ----------------------------------------------------------------------------------------------

test('the constant is the reference\'s: 0.3 seconds a word', () => {
  assert.equal(SECONDS_PER_WORD, 0.3);
});

test('a twelve-word line shown for one second is short: one finding with its words, its time and the time it needs', () => {
  const r = read(90, (f) => (f >= 30 && f < 60 ? [item(1, TWELVE)] : []));
  assert.equal(r.short.length, 1, JSON.stringify(r));
  const s = r.short[0];
  assert.equal(s.text, TWELVE);
  assert.equal(s.words, 12);
  near(s.shownS, 1.0, 'shown');
  near(s.needS, 3.6, 'needed');
  near(s.t, 1.0, 'first shown at');
  assert.match(s.message, /12 words/);
  assert.match(s.message, /1\.00 s/);
  assert.match(s.message, /3\.60 s/);
  assert.deepEqual(r.unjudged, []);
});

test('the same line shown for four seconds has its time', () => {
  const r = read(150, (f) => (f >= 10 && f < 130 ? [item(1, TWELVE)] : []));
  assert.deepEqual(r.short, []);
  assert.deepEqual(r.unjudged, []);
  assert.equal(r.texts, 1);
});

test('the boundary is the constant: ten words pass at 3.0 s and are short at 2.9 s', () => {
  const TEN = 'a1 a2 a3 a4 a5 a6 a7 a8 a9 a10';
  const exact = read(120, (f) => (f >= 10 && f < 100 ? [item(1, TEN)] : []));
  assert.deepEqual([exact.short, exact.unjudged], [[], []], 'exactly enough is enough: not short, and not "could not judge"');
  const r = read(120, (f) => (f >= 10 && f < 97 ? [item(1, TEN)] : []));
  assert.equal(r.short.length, 1);
  near(r.short[0].shownS, 2.9, 'shown');
  near(r.short[0].needS, 3.0, 'needed');
});

// ---- what "shown" means: from the end of the entrance to the start of the exit -------------------------------

test('a fade is not reading time: one second of fading in and one second at rest is one second shown', () => {
  const rising = (f) => (f < 60 ? 0.1 + (0.9 * (f - 30)) / 30 : 1);   // from 10 % to full over frames 30 to 59, then still
  const fading = (f) => (f < 30 ? [] : f < 90 ? [item(1, 'four words fade in', { alpha: rising(f) })] : []);
  const r = read(100, fading);
  assert.equal(r.short.length, 1, 'four words need 1.2 s and rest for 1.0');
  near(r.short[0].shownS, 1.0, 'shown');
  near(r.short[0].onScreenS, 2.0, 'on screen');
  assert.match(r.short[0].message, /at rest for 1\.00 s of the 2\.00 s/);
  assert.deepEqual(read(100, (f) => (f < 30 ? [] : f < 90 ? [item(1, 'three words fade', { alpha: rising(f) })] : [])).short, [], 'three words need 0.9 s');
});

test('a move is not reading time: a line sliding 20 px a frame has not arrived until it stops', () => {
  const sliding = (f) => (f < 10 ? [] : f < 70 ? [item(1, 'four words slide in', { x: Math.max(100, 700 - (f - 10) * 20) })] : []);
  const r = read(80, sliding);
  assert.equal(r.short.length, 1);
  near(r.short[0].shownS, 1.0, 'shown');   // at x=100 from frame 40 to 69
});

test('a size is part of rest: a line still growing 20 px a frame has not arrived', () => {
  const growing = (f) => (f < 10 ? [] : f < 50 ? [item(1, 'four words grow in', { w: Math.min(300, 100 + (f - 10) * 20) })] : []);
  const r = read(60, growing);
  assert.equal(r.short.length, 1);
  near(r.short[0].shownS, 1.0, 'shown');   // 300 wide from frame 20 to 49
});

test('a line that fades out is shown until the fade begins', () => {
  const leaving = (f) => (f < 10 ? [] : f < 70 ? [item(1, 'four words fade out', { alpha: f < 40 ? 1 : Math.max(0, 1 - (f - 39) / 30) })] : []);
  const r = read(80, leaving);
  assert.equal(r.short.length, 1);
  near(r.short[0].shownS, 1.0, 'shown');   // frames 10 to 39
});

test('rest is steadiness, not full opacity: a caption designed at 70 % counts once it stops changing', () => {
  assert.deepEqual(read(60, (f) => (f >= 10 && f < 50 ? [item(1, 'a quiet caption', { alpha: 0.7 })] : [])).short, []);
});

test('a text below the opacity at which it reads as gone is not on screen', () => {
  const r = read(60, (f) => [item(1, 'invisible words here', { alpha: 0.02 })]);
  assert.equal(r.texts, 0);
  assert.deepEqual(r.short, []);
});

test('a slow drift is rest: half a pixel a frame does not stop the count', () => {
  const r = read(60, (f) => (f >= 10 && f < 50 ? [item(1, 'three drifting words', { y: 100 + f * 0.5 })] : []));
  assert.deepEqual(r.short, []);
  assert.deepEqual(r.unjudged, [], 'timed, and long enough: not "never at rest"');
});

test('a text that stays for the whole film is shown for the whole film', () => {
  const r = read(30, () => [item(1, 'one two three')]);
  assert.deepEqual(r.short, []);
  const short = read(30, () => [item(1, 'one two three four')]);   // 1.0 s, four words need 1.2
  near(short.short[0].shownS, 1.0, 'every frame counts, the first and the last');
});

// ---- a text the same element replaces, and a text shown twice --------------------------------------------------

test('a counter is judged in its last form only: the values it passes through are its entrance', () => {
  const counting = (f) => (f < 10 ? [] : [item(1, String(Math.min(10, f - 10)))]);
  const r = read(60, counting);
  assert.deepEqual(r.short, []);
  assert.equal(r.texts, 1, 'only "10" is a text to read');
});

test('a counter cut away as it lands is short, once, for its last value', () => {
  const r = read(40, (f) => (f < 10 ? [] : f < 23 ? [item(1, String(Math.min(10, f - 10)))] : []));
  assert.deepEqual(r.short.map((s) => s.text), ['10']);
});

test('a text repeated in the next scene is one text: its time is the two showings together', () => {
  const twice = (f) => (f < 5 ? [] : f < 20 ? [item(1, 'the same three')] : f < 35 ? [item(2, 'the same three', { y: 400 })] : []);
  const r = read(40, twice);
  assert.deepEqual(r.short, [], 'two showings of 0.5 s for a text that needs 0.9');
  assert.equal(r.texts, 1);
});

test('the same words twice on screen at once are read once: the time is not doubled', () => {
  const r = read(40, (f) => (f >= 5 && f < 20 ? [item(1, 'the same three'), item(2, 'the same three', { y: 400 })] : []));
  assert.equal(r.short.length, 1);
  near(r.short[0].shownS, 0.5, 'shown');
});

test('one finding per text, however many elements carry it', () => {
  const r = read(60, (f) => (f % 20 < 3 ? [item(1 + Math.floor(f / 20), 'four words flash by')] : []));
  assert.equal(r.short.length, 1);
});

// ---- could not judge: never a finding, never a pass ---------------------------------------------------------------

test('a text never whole on the frame cannot be timed: not judged, and said', () => {
  const r = read(60, () => [item(1, 'a strip of numerals', { cut: 1 })]);
  assert.deepEqual(r.short, []);
  assert.equal(r.unjudged.length, 1);
  assert.equal(r.unjudged[0].why, 'never-whole');
  assert.match(r.unjudged[0].message, /never whole/);
});

test('a text carried out of its window after a short rest was in transit (a drum, a reel): not judged', () => {
  const drum = (f) => [item(1, '0', f < 2 ? {} : f < 6 ? { y: 100 - (f - 1) * 30 } : { y: -50, cut: 1 })];
  const r = read(60, drum);
  assert.deepEqual(r.short, []);
  assert.equal(r.unjudged.length, 1);
  assert.equal(r.unjudged[0].why, 'in-transit');
});

test('a text pushed off the frame after a short rest is short: leaving the frame is its exit', () => {
  const pushed = (f) => [item(1, 'four words pushed away', f < 10 ? {} : f < 20 ? { x: 100 + (f - 9) * 120 } : { x: 1400, cut: 2 })];
  const r = read(60, pushed);
  assert.equal(r.short.length, 1);
  near(r.short[0].shownS, 10 / FPS, 'shown');
  assert.deepEqual(r.unjudged, []);
});

test('a text that is on screen long enough but never at rest cannot be timed: not judged', () => {
  const r = read(90, (f) => [item(1, 'credits roll past', { y: 500 - f * 4 })]);
  assert.deepEqual(r.short, []);
  assert.equal(r.unjudged.length, 1);
  assert.equal(r.unjudged[0].why, 'never-at-rest');
});

test('a one-frame flash is short, not "could not judge"', () => {
  const r = read(60, (f) => (f === 20 ? [item(1, 'blink and gone')] : []));
  assert.equal(r.short.length, 1);
  near(r.short[0].onScreenS, 1 / FPS, 'on screen');
  assert.deepEqual(r.unjudged, []);
});

// ---- words --------------------------------------------------------------------------------------------------------

test('a word is a run of characters that holds a letter or a digit: a number, a price and a short label each count once', () => {
  assert.equal(wordsOf('Reading costs time'), 3);
  assert.equal(wordsOf('3,000'), 1);
  assert.equal(wordsOf('€12.99'), 1);
  assert.equal(wordsOf('20%'), 1);
  assert.equal(wordsOf('12 March 2026'), 3);
  assert.equal(wordsOf('frame-by-frame'), 1);
  assert.equal(wordsOf('motion.mjs --self-test'), 2);
  assert.equal(wordsOf('— · →'), 0);
  assert.equal(wordsOf('yes — no'), 2);
  assert.equal(wordsOf('șapte țări'), 2);
  assert.equal(wordsOf(''), 0);
  assert.equal(wordsOf('one\ttwo\nthree  four'), 4, 'any white space parts two words, not only one plain space');
});

test('a block with no word in it (a rule of dashes, a lone comma) is not a text to read', () => {
  const r = read(30, (f) => (f === 10 ? [item(1, ','), item(2, '— —')] : []));
  assert.equal(r.texts, 0);
  assert.deepEqual(r.short, []);
});

// ---- coverage ---------------------------------------------------------------------------------------------------

test('coverage: fewer than four samples is inconclusive; no text is zero texts, for the gate to say so', () => {
  assert.equal(read(3, () => [item(1, 'one two three')]).coverage.status, 'inconclusive');
  const none = read(30, () => []);
  assert.equal(none.coverage.status, 'complete');
  assert.equal(none.texts, 0);
});

test('with a stride, only the frames between the first and the last sample are known: ten samples three frames apart are 28 frames for sure', () => {
  const r = read(20, (f) => (f >= 5 && f < 15 ? [item(1, 'four words every third')] : []), { stride: 3 });
  assert.equal(r.short.length, 1, 'at most 32 frames, and four words need 36');
  near(r.short[0].shownS, 28 / FPS, 'shown');
  assert.equal(r.coverage.stride, 3);
  // and stillness is a speed, not a step: 2 px between samples three frames apart is under a pixel a frame
  const slow = read(40, (f) => (f >= 5 && f < 35 ? [item(1, 'three slow words', { y: 100 + f * 2 })] : []), { stride: 3 });
  assert.deepEqual([slow.short, slow.unjudged], [[], []]);
});

// ---- one element, several texts: each is a showing of its own ----------------------------------------------------

const CAPTION = (n) => `caption ${n} says these seven words here now too`.replace(String(n), ['one', 'two', 'three', 'four'][n]);

test('captions swapped inside one element are each a text: one shown for half a second is short, however long the last one stays', () => {
  const r = read(345, (f) => [item(1, CAPTION(f < 15 ? 0 : f < 30 ? 1 : f < 45 ? 2 : 3))]);
  assert.equal(r.texts, 4);
  assert.deepEqual(r.short.map((s) => s.text), [CAPTION(0), CAPTION(1), CAPTION(2)]);
  near(r.short[1].shownS, 0.5, 'the second caption');
  assert.equal(r.counting, 0);
  assert.deepEqual(r.unjudged, []);
});

test('a caption up for one frame between two others was never at rest: the text before and the text after are not its own', () => {
  const r = read(200, (f) => [item(1, f < 100 ? 'the words before' : f === 100 ? 'now' : 'the words after')]);
  assert.deepEqual(r.short.map((s) => [s.text, s.shownS]), [['now', 0]]);
  assert.deepEqual(r.unjudged, []);
});

test('a text that differs from the next one only in its digits is a value counting: its values are counted, and only the last is timed', () => {
  const r = read(60, (f) => (f < 10 ? [] : [item(1, String(Math.min(10, f - 10)))]));
  assert.equal(r.texts, 1);
  assert.equal(r.counting, 10, 'the ten values from 0 to 9');
  const steps = read(90, (f) => [item(1, `Step ${f < 15 ? 1 : f < 30 ? 2 : 3} of 3`)]);
  assert.equal(steps.texts, 1, 'digits only: read as one value counting');
  assert.equal(steps.counting, 2, 'and the two it passed through are counted, for the line to say');
});

test('a counter that lands and is then replaced by words is two texts: the landed value is timed', () => {
  const r = read(100, (f) => [item(1, f < 10 ? String(f) : f < 13 ? '10' : 'ten gates in a row')]);
  assert.deepEqual(r.short.map((s) => s.text), ['10']);
  assert.equal(r.texts, 2);
});

// ---- sampling: what a stride can know ----------------------------------------------------------------------------

test('the frame rate and the stride are not assumed: the judge refuses to run without them', () => {
  const fr = frames(10, () => [item(1, 'one two three')]);
  assert.throws(() => analyseReading(fr, { stride: 1 }), /frame rate/);
  assert.throws(() => analyseReading(fr, { fps: FPS }), /stride/);
  assert.throws(() => analyseReading(fr), /frame rate/);
});

test('with a stride, a time that could be either side of what the text needs is not judged: never a pass, never a finding', () => {
  // four words need 36 frames. n samples three frames apart: surely (n - 1) * 3 + 1 frames, at most (n + 1) * 3 - 1,
  // and one sample (3 frames) is taken off the first and added to the second before either is compared.
  const shown = (n) => read(40, (f) => (f >= 5 && f < 5 + n ? [item(1, 'four words every third')] : []), { stride: 3 });
  const sure = shown(14);                                   // 40 frames for sure, 37 with one sample off
  assert.deepEqual([sure.short, sure.unjudged], [[], []]);
  const almost = shown(13);                                 // 37 for sure, 34 with one sample off: not called enough
  assert.deepEqual([almost.short.length, almost.unjudged.map((u) => u.why)], [0, ['too-coarse']]);
  const short = shown(10);                                  // at most 32, 35 with one sample on: short
  assert.equal(short.short.length, 1);
  near(short.short[0].shownS, 28 / 30, 'the finding states what the samples prove, nothing taken off');
  const notShort = shown(11);                               // at most 35, 38 with one sample on: not called short
  assert.deepEqual([notShort.short.length, notShort.unjudged.map((u) => u.why)], [0, ['too-coarse']]);
  const between = shown(12);                                // 34 for sure and 38 at most: 31 to 41 with the sample
  assert.deepEqual(between.short, []);
  assert.equal(between.unjudged.length, 1);
  assert.equal(between.unjudged[0].why, 'too-coarse');
  assert.match(between.unjudged[0].message, /between 1\.03 s and 1\.37 s/);
  assert.match(between.unjudged[0].message, /1\.20 s/);
});

test('with a stride, a fade is still a speed: 0.2 of opacity a second is rest three frames apart, 1 a second is not', () => {
  const slow = read(40, (f) => (f >= 5 && f < 35 ? [item(1, 'three slow words', { alpha: 0.3 + f * 0.02 })] : []), { stride: 3 });
  assert.deepEqual([slow.short, slow.unjudged], [[], []]);
  const fast = read(40, (f) => (f >= 5 && f < 35 ? [item(1, 'three fading words', { alpha: Math.min(1, 0.06 + (f % 9) * 0.1) })] : []), { stride: 3 });
  assert.equal(fast.unjudged.length + fast.short.length, 1, 'not at rest');
});

test('a sample is not at rest because the sample beside it is cut: a line unmasked for one frame and then thrown away never rested', () => {
  const r = read(60, (f) => [item(1, 'word', f < 10 ? { cut: 1 } : f === 10 ? {} : { x: 100 + (f - 10) * 40 })].filter(() => f < 31));
  assert.deepEqual(r.short, []);
  assert.equal(r.unjudged.length, 1);
  assert.equal(r.unjudged[0].why, 'never-at-rest');
});

test('findings come in the order the texts first appear, not in the order of the elements that carry them', () => {
  const r = read(90, (f) => [item(1, f < 60 ? 'a headline that stays' : 'late four words here'), ...(f >= 10 && f < 15 ? [item(2, 'early four words here', { y: 400 })] : [])].filter((i) => f < 65 || i[0] !== 1));
  assert.deepEqual(r.short.map((s) => s.text), ['early four words here', 'late four words here']);
});

// ---- the verdict: what the gate's line says ----------------------------------------------------------------------

const verdict = (n, at, opts = {}) => readingVerdict('film', read(n, at, opts));

test('verdict: a deck is not judged, and says so', () => {
  const v = readingVerdict('deck');
  assert.equal(v.result, 'SKIP');
  assert.match(v.detail, /not judged for a deck/);
});

test('verdict: every text has its time, every frame sampled: pass', () => {
  const v = verdict(60, (f) => (f >= 5 && f < 50 ? [item(1, 'three calm words')] : []));
  assert.equal(v.result, 'pass');
  assert.match(v.detail, /1 text\(s\)/);
});

test('verdict: a short text warns', () => {
  const v = verdict(90, (f) => (f >= 30 && f < 60 ? [item(1, TWELVE)] : []));
  assert.equal(v.result, 'WARN');
  assert.match(v.detail, /1 of 1 text\(s\)/);
  assert.match(v.detail, /12 words/);
});

test('verdict: a text that could not be timed beside a short one does not hide it: WARN, and both are on the line', () => {
  const v = verdict(90, (f) => [item(1, 'a strip of numerals', { cut: 1 }), ...(f >= 30 && f < 60 ? [item(2, TWELVE, { y: 300 })] : [])]);
  assert.equal(v.result, 'WARN');
  assert.match(v.detail, /1 of 2 text\(s\)/);
  assert.match(v.detail, /1 text\(s\) could not be judged/);
  assert.match(v.detail, /never whole/);
});

test('verdict: a text that could not be timed, and nothing short: could not judge, never a pass', () => {
  const v = verdict(90, (f) => [item(1, 'a strip of numerals', { cut: 1 }), item(2, 'three calm words', { y: 300 })]);
  assert.equal(v.result, 'SKIP');
  assert.match(v.detail, /could not judge the whole film/);
  assert.match(v.detail, /the other 1 text\(s\)/);
});

test('verdict: no text found is could not judge, and too few samples is inconclusive: neither is a pass', () => {
  const none = verdict(30, () => []);
  assert.equal(none.result, 'SKIP');
  assert.match(none.detail, /no text found/);
  const few = verdict(3, () => [item(1, 'one two three')]);
  assert.equal(few.result, 'SKIP');
  assert.match(few.detail, /inconclusive/);
});

test('verdict: with a stride nothing is a pass, because a text between two samples is not seen; a short text still warns', () => {
  const clean = verdict(40, (f) => (f >= 2 && f < 38 ? [item(1, 'three calm words')] : []), { stride: 3 });
  assert.equal(clean.result, 'SKIP');
  assert.match(clean.detail, /every 3/);
  assert.match(clean.detail, /between two samples/);
  const short = verdict(40, (f) => (f >= 5 && f < 10 ? [item(1, 'four words every third')] : []), { stride: 3 });
  assert.equal(short.result, 'WARN');
  assert.match(short.detail, /between two samples/);
});

test('verdict: values a number counted through are said on the line, pass or not', () => {
  const v = verdict(60, (f) => (f < 10 ? [] : [item(1, String(Math.min(10, f - 10)))]));
  assert.equal(v.result, 'pass');
  assert.match(v.detail, /10 value\(s\)/);
  assert.match(v.detail, /not timed/);
});

// ---- the recorder, on real pages ------------------------------------------------------------------------------------

const b = { browser: null, context: null };
before(async () => {
  b.browser = await chromium.launch();
  b.context = await b.browser.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
});
after(async () => { await b.browser?.close(); });

async function page(body, style = '') {
  const p = await b.context.newPage();
  await p.setContent(`<!doctype html><meta charset="utf-8"><style>*{margin:0;box-sizing:border-box}body{width:800px;height:600px;overflow:hidden;font:20px/1.4 sans-serif}${style}</style>${body}`);
  return p;
}
const texts = (items) => items.map((i) => i[1]).sort();
const byText = (items, t) => items.find((i) => i[1] === t);

test('recorder: a text block is the words that share a line box owner, and a line break or a nested block separates words', async () => {
  const p = await page('<h1>Two <b>bold</b> words</h1><p>Line one<br>line two</p><div>one<p>two</p>three</div><section><span class="w">A</span> <span class="w">B</span></section>', '.w{display:inline-block}');
  assert.deepEqual(texts(await p.evaluate(recordText)), ['A B', 'Line one line two', 'Two bold words', 'one three', 'two']);
  await p.close();
});

test('recorder: what is not shown is not recorded, and neither is a drawing (svg) or code; text under data-bleed is text', async () => {
  const p = await page('<p>seen</p><p style="display:none">gone</p><p style="visibility:hidden">hidden</p><p data-bleed>decoration</p><div data-bleed><p>under decoration</p></div><svg width="100" height="40"><text y="20">in a drawing</text></svg><script>var x = "code";</script>');
  assert.deepEqual(texts(await p.evaluate(recordText)), ['decoration', 'seen', 'under decoration']);
  await p.close();
});

test('recorder: opacity multiplies down the tree, and a block is as visible as its faintest word', async () => {
  const p = await page('<div style="opacity:.5"><p id="a" style="opacity:.5">quarter</p></div><p>two <span style="opacity:.2">words</span></p>');
  const items = await p.evaluate(recordText);
  assert.equal(byText(items, 'quarter')[2], 0.25);
  assert.equal(byText(items, 'two words')[2], 0.2);
  await p.close();
});

test('recorder: a text cut by a window is 1, by the frame 2, and a tight line whose glyphs only poke out of its mask is whole', async () => {
  const p = await page(
    '<div class="win"><p id="in">inside</p></div>'
    + '<div class="win"><p id="out" style="translate:0 60px">rolled away</p></div>'
    + '<div class="win" style="width:40px"><p id="wide" style="white-space:nowrap">far too wide for it</p></div>'
    + '<p id="edge" style="position:absolute;left:760px;top:300px;white-space:nowrap">past the edge</p>'
    + '<div class="mask"><span class="mv">masked line</span></div>',
    '.win{overflow:hidden;width:300px;height:40px}.mask{overflow:hidden;width:300px;line-height:.8;font-size:40px}.mv{display:block}');
  const items = await p.evaluate(recordText);
  assert.equal(byText(items, 'inside')[7], 0);
  assert.equal(byText(items, 'rolled away')[7], 1);
  assert.equal(byText(items, 'far too wide for it')[7], 1);
  assert.equal(byText(items, 'past the edge')[7], 2);
  assert.equal(byText(items, 'masked line')[7], 0);
  await p.close();
});

test('recorder: a text past the edge of the frame is cut by the frame on a page where nothing clips it', async () => {
  const p = await page('<p>inside</p><p style="position:absolute;left:760px;top:300px;white-space:nowrap">past the edge</p>', 'body{overflow:visible}');
  const items = await p.evaluate(recordText);
  assert.equal(byText(items, 'inside')[7], 0);
  assert.equal(byText(items, 'past the edge')[7], 2);
  await p.close();
});

test('recorder: an element keeps its id from one call to the next, and its new words are read', async () => {
  const p = await page('<p id="n">1</p><p>still</p>');
  const first = await p.evaluate(recordText);
  await p.evaluate(() => { document.getElementById('n').textContent = '2'; });
  const second = await p.evaluate(recordText);
  assert.equal(byText(first, '1')[0], byText(second, '2')[0]);
  assert.equal(byText(first, 'still')[0], byText(second, 'still')[0]);
  assert.notEqual(byText(first, '1')[0], byText(first, 'still')[0]);
  await p.close();
});

test('recorder and analysis together: a line that a page shows for half a second is short', async () => {
  const p = await page('<p id="line" style="opacity:0">five words on the screen</p>');
  const rec = [];
  for (let f = 0; f < 40; f++) {
    await p.evaluate((n) => { document.getElementById('line').style.opacity = n >= 10 && n < 25 ? '1' : '0'; }, f);
    rec.push({ t: f / FPS, scene: 'one', items: await p.evaluate(recordText) });
  }
  const r = analyseReading(rec, { fps: FPS, stride: 1 });
  assert.equal(r.short.length, 1);
  assert.equal(r.short[0].words, 5);
  near(r.short[0].shownS, 0.5, 'shown');
  await p.close();
});

test('recorder and analysis together: three captions a page swaps inside one element are three texts, and the brief one is short', async () => {
  const p = await page('<p id="cap"></p>');
  const caps = ['the first caption has six words', 'and the second is gone at once', 'the last one stays to be read'];
  const rec = [];
  for (let f = 0; f < 150; f++) {
    await p.evaluate((text) => { document.getElementById('cap').textContent = text; }, caps[f < 70 ? 0 : f < 80 ? 1 : 2]);
    rec.push({ t: f / FPS, scene: 'one', items: await p.evaluate(recordText) });
  }
  const r = analyseReading(rec, { fps: FPS, stride: 1 });
  assert.equal(r.texts, 3);
  assert.deepEqual(r.short.map((s) => s.text), [caps[1]]);
  await p.close();
});

test('recorder and analysis together: a tilted headline marked data-bleed for the layout audit is still a text, and still short', async () => {
  const p = await page('<h1 id="h" data-bleed style="margin:120px;width:500px;rotate:-4deg;opacity:0">a tilted headline that runs to nine whole words</h1>');
  const rec = [];
  for (let f = 0; f < 60; f++) {
    await p.evaluate((n) => { document.getElementById('h').style.opacity = n >= 10 && n < 40 ? '1' : '0'; }, f);
    rec.push({ t: f / FPS, scene: 'one', items: await p.evaluate(recordText) });
  }
  const r = analyseReading(rec, { fps: FPS, stride: 1 });
  assert.equal(r.texts, 1);
  assert.equal(r.short.length, 1);
  assert.equal(r.short[0].words, 9);
  await p.close();
});
