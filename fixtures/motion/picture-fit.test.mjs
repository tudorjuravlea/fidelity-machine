// Picture fit, inside the pictures gate of `motion.mjs check` (CONTRACT.md §Invocation contract): a picture
// whose shape is not its box's and is stretched to it (FAIL) or cut to it (WARN), and a picture drawn
// larger than its own pixels (soft, WARN). Two halves, proved apart:
//   judgePictures    on plain records, so each rule and each number is proved alone;
//   recordPictures   on real pages in the pinned Chromium, so the sizes are the ones the browser used.
//   node --test "fixtures/motion/*.test.mjs"
// Needs the pinned Chromium (npx playwright install chromium), like motion.mjs itself.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import pngjs from 'pngjs';
import * as core from '../../scripts/continuity-core.mjs';

const { ASPECT_TOLERANCE, SOFT_SCALE, TINY_SOURCE, PICTURES_LIMIT, judgePictures, recordPictures, picturesVerdict } = core;

const pic = (o = {}) => ({ id: 1, what: 'img "shot"', where: 'open rest', natW: 400, natH: 200, boxW: 400, boxH: 200, fit: 'fill', k: 1, squash: 0, vector: false, crop: false, ...o });
const judge = (...pics) => judgePictures(pics);
const quiet = (r) => assert.deepEqual([r.stretched, r.cropped, r.soft], [[], [], []], JSON.stringify(r));

// ---- the numbers ---------------------------------------------------------------------------------------------

test('the thresholds are stated: a shape may differ by 3 %, a picture may be drawn at up to 1.5 times its pixels', () => {
  assert.equal(ASPECT_TOLERANCE, 0.03);
  assert.equal(SOFT_SCALE, 1.5);
});

// ---- stretched ------------------------------------------------------------------------------------------------

test('a picture filled into a box of another shape is stretched: one finding with both sizes and by how much', () => {
  const r = judge(pic({ boxW: 300, boxH: 300 }));
  assert.equal(r.stretched.length, 1);
  assert.match(r.stretched[0].message, /img "shot"/);
  assert.match(r.stretched[0].message, /400 × 200/);
  assert.match(r.stretched[0].message, /300 × 300/);
  assert.match(r.stretched[0].message, /100 %/);
  assert.match(r.stretched[0].message, /open rest/);
  assert.deepEqual(r.cropped, []);
});

test('the same shape at another size is not stretched, and neither is a difference inside the tolerance', () => {
  quiet(judge(pic({ boxW: 200, boxH: 100 })));
  quiet(judge(pic({ boxW: 400, boxH: 204 })));          // 2 %
  quiet(judge(pic({ boxW: 392, boxH: 200 })));          // 2 % the other way
  assert.equal(judge(pic({ boxW: 400, boxH: 210 })).stretched.length, 1);   // 5 %
  assert.equal(judge(pic({ boxW: 380, boxH: 200 })).stretched.length, 1);   // 5 % the other way
});

test('a stretched picture is never right: data-crop does not excuse it', () => {
  assert.equal(judge(pic({ boxW: 300, boxH: 300, crop: true })).stretched.length, 1);
});

// ---- cropped ----------------------------------------------------------------------------------------------------

test('a picture that covers a box of another shape is cropped: the share and the pixels cut are named', () => {
  const r = judge(pic({ natW: 390, natH: 844, boxW: 390, boxH: 693.33, fit: 'cover' }));   // a 9:19.5 capture in a 9:16 box
  assert.equal(r.cropped.length, 1);
  assert.match(r.cropped[0].message, /18 % of its height/);
  assert.match(r.cropped[0].message, /151 px/);
  assert.deepEqual(r.stretched, []);
  const wide = judge(pic({ natW: 400, natH: 200, boxW: 200, boxH: 200, fit: 'cover' }));
  assert.match(wide.cropped[0].message, /50 % of its width/);
  assert.match(wide.cropped[0].message, /200 px/);
});

test('a cover inside the tolerance is not a crop', () => {
  quiet(judge(pic({ natW: 390, natH: 844, boxW: 415, boxH: 901, fit: 'cover' })));   // the kit's phone screen and a 390 × 844 capture
});

test('a crop the piece declares with data-crop is not a finding, and is counted', () => {
  const r = judge(pic({ boxW: 200, boxH: 200, fit: 'cover', crop: true }));
  quiet(r);
  assert.equal(r.declared, 1);
});

test('a crop declared at one rest pose does not excuse the same picture cut, undeclared, at another', () => {
  const r = judge(pic({ boxW: 200, boxH: 200, fit: 'cover', crop: true }), pic({ where: 'close rest', boxW: 200, boxH: 200, fit: 'cover' }));
  assert.equal(r.declared, 1);
  assert.deepEqual(r.cropped.map((c) => c.where), ['close rest']);
});

test('contain letterboxes: a box of another shape is not a finding', () => {
  quiet(judge(pic({ boxW: 300, boxH: 300, fit: 'contain' })));
});

// ---- soft -------------------------------------------------------------------------------------------------------

test('a picture drawn at twice its pixels is soft: the factor and the pixels it has are named', () => {
  const r = judge(pic({ boxW: 800, boxH: 400 }));
  assert.equal(r.soft.length, 1);
  assert.match(r.soft[0].message, /2\.00 times/);
  assert.match(r.soft[0].message, /400 × 200/);
});

test('up to the factor is not soft, past it is', () => {
  quiet(judge(pic({ boxW: 560, boxH: 280 })));                 // 1.4
  quiet(judge(pic({ boxW: 600, boxH: 300 })));                 // 1.5 exactly
  assert.equal(judge(pic({ boxW: 640, boxH: 320 })).soft.length, 1);   // 1.6
});

test('the scale is the one the fit draws at: cover the larger ratio, contain the smaller, none 1, scale-down never up', () => {
  assert.equal(judge(pic({ boxW: 800, boxH: 800, fit: 'cover', crop: true })).soft.length, 1, 'cover: 4 times in height');
  quiet(judge(pic({ boxW: 400, boxH: 800, fit: 'contain' })));                                  // contain: 1 in width
  assert.equal(judge(pic({ boxW: 800, boxH: 800, fit: 'contain' })).soft.length, 1, 'contain: 2 in width');
  quiet(judge(pic({ boxW: 2000, boxH: 2000, fit: 'none' })));
  quiet(judge(pic({ boxW: 2000, boxH: 2000, fit: 'scale-down' })));
});

test('a transform that enlarges the picture counts: its own pixels at 1, zoomed to 2, is soft', () => {
  assert.equal(judge(pic({ k: 2 })).soft.length, 1);
  quiet(judge(pic({ boxW: 800, boxH: 400, k: 0.5 })));
});

test('a vector picture has no pixels to stretch or to run out of; a cover still crops it', () => {
  quiet(judge(pic({ vector: true, boxW: 300, boxH: 300 })));
  quiet(judge(pic({ vector: true, boxW: 4000, boxH: 2000 })));
  assert.equal(judge(pic({ vector: true, boxW: 200, boxH: 200, fit: 'cover' })).cropped.length, 1);
});

// ---- one picture, seen at several rests --------------------------------------------------------------------------------

test('a picture seen at two rests is one picture: the largest scale is the one judged, at the rest it was seen', () => {
  const r = judge(pic({ where: 'open rest' }), pic({ where: 'proto rest', k: 2 }), pic({ id: 2, what: 'img "other"' }));
  assert.equal(r.measured, 2);
  assert.equal(r.soft.length, 1);
  assert.match(r.soft[0].message, /proto rest/);
});

test('a later rest where the picture is right does not clear what an earlier rest showed', () => {
  const soft = judge(pic({ where: 'open rest', k: 2 }), pic({ where: 'proto rest' }));
  assert.equal(soft.measured, 1);
  assert.equal(soft.soft.length, 1);
  assert.match(soft.soft[0].message, /open rest/);
  const stretched = judge(pic({ where: 'open rest', boxW: 400, boxH: 100 }), pic({ where: 'proto rest' }));
  assert.equal(stretched.stretched.length, 1);
  assert.match(stretched.stretched[0].message, /open rest/);
  const cropped = judge(pic({ where: 'open rest', fit: 'cover', boxW: 400, boxH: 100 }), pic({ where: 'proto rest', fit: 'cover' }));
  assert.equal(cropped.cropped.length, 1);
  assert.match(cropped.cropped[0].message, /open rest/);
});

test('a picture with no size (nothing decoded, nothing laid out) is not measured', () => {
  const r = judge(pic({ natW: 0, natH: 0 }), pic({ id: 2, boxW: 0, boxH: 0 }));
  assert.equal(r.measured, 0);
  quiet(r);
});

// ---- the edges of the numbers --------------------------------------------------------------------------------------

test('exactly the tolerance is neither stretched nor cropped; a hair past it is', () => {
  quiet(judge(pic({ natW: 100, natH: 100, boxW: 103, boxH: 100 })));
  quiet(judge(pic({ natW: 100, natH: 100, boxW: 103, boxH: 100, fit: 'cover' })));
  assert.equal(judge(pic({ natW: 100, natH: 100, boxW: 103.2, boxH: 100 })).stretched.length, 1);
  assert.equal(judge(pic({ natW: 100, natH: 100, boxW: 103.2, boxH: 100, fit: 'cover' })).cropped.length, 1);
});

test('the share and the pixels cut are of the picture, in the data as on the line, and a transform does not change them', () => {
  const r = judge(pic({ natW: 400, natH: 200, boxW: 100, boxH: 200, fit: 'cover' }));   // drawn 400 × 200, 300 px of width cut
  assert.deepEqual([r.cropped[0].side, r.cropped[0].cutPx, r.cropped[0].cutPct], ['width', 300, 75]);
  const zoomed = judge(pic({ natW: 400, natH: 200, boxW: 100, boxH: 200, fit: 'cover', k: 1.4 }));
  assert.deepEqual([zoomed.cropped[0].cutPx, zoomed.cropped[0].cutPct], [300, 75]);
});

test('soft is judged at the largest scale a picture is seen at, whichever rest comes first', () => {
  const up = judge(pic({ where: 'a', k: 2 }), pic({ where: 'b', k: 3 }));
  const down = judge(pic({ where: 'a', k: 3 }), pic({ where: 'b', k: 2 }));
  assert.match(up.soft[0].message, /3\.00 times/);
  assert.match(down.soft[0].message, /3\.00 times/);
  assert.equal(down.soft[0].scale, 3);
});

// ---- a source with nothing in it to distort ------------------------------------------------------------------------

test('a picture of a few pixels a side (a rule, a swatch, a gradient strip) has nothing to stretch or to soften: counted, not judged', () => {
  assert.equal(TINY_SOURCE, 4);
  const rule = judge(pic({ natW: 1, natH: 1, boxW: 600, boxH: 2 }));
  quiet(rule);
  assert.equal(rule.plain, 1);
  assert.equal(rule.measured, 0, 'a picture that is not judged is not counted as measured');
  const strip = judge(pic({ natW: 4, natH: 256, boxW: 600, boxH: 300 }));
  quiet(strip);
  assert.equal(strip.plain, 1);
  const real = judge(pic({ natW: 5, natH: 5, boxW: 600, boxH: 2 }));
  assert.equal(real.stretched.length, 1, 'five pixels a side is a picture');
  assert.equal(real.soft.length, 1);
  assert.equal(real.plain, 0);
});

// ---- a transform that squashes ---------------------------------------------------------------------------------------

test('a transform that scales one axis more than the other squashes the picture: stretched, whatever its fit', () => {
  const r = judge(pic({ squash: 0.6, k: 1.6, fit: 'contain' }));
  assert.equal(r.stretched.length, 1);
  assert.match(r.stretched[0].message, /transform/);
  assert.match(r.stretched[0].message, /60 %/);
  assert.equal(judge(pic({ squash: 0.6, vector: true })).stretched.length, 1, 'a vector is squashed too');
});

test('a uniform zoom is not a squash, and neither is one inside the tolerance', () => {
  assert.deepEqual(judge(pic({ squash: 0, k: 1.4 })).stretched, []);
  assert.deepEqual(judge(pic({ squash: 0.02 })).stretched, []);
  assert.deepEqual(judge(pic({ squash: 0.03 })).stretched, []);
  assert.equal(judge(pic({ squash: 0.04 })).stretched.length, 1);
});

test('a box of another shape and a squash on one picture are one finding, the worse one', () => {
  const r = judge(pic({ boxW: 300, boxH: 300, squash: 0.2 }));
  assert.equal(r.stretched.length, 1);
  assert.match(r.stretched[0].message, /object-fit: fill/);
});

// ---- the verdict: what the gate's line says --------------------------------------------------------------------------

const said = (o = {}) => picturesVerdict({ missing: [], fit: judge(pic()), rests: 3, unseen: 0, videos: 0, ...o });

test('verdict: nothing wrong is a pass that says what was measured and where', () => {
  const v = said();
  assert.equal(v.result, 'pass');
  assert.match(v.detail, /every <img> decoded/);
  assert.match(v.detail, /1 picture\(s\) measured at 3 rest pose\(s\)/);
});

test('verdict: a picture that did not decode fails, and so does a stretched one; a cropped or a soft one warns', () => {
  assert.equal(said({ missing: ['gone.png'] }).result, 'FAIL');
  assert.match(said({ missing: ['gone.png'] }).detail, /1 picture\(s\) did not decode: gone\.png/);
  assert.equal(said({ fit: judge(pic({ boxW: 300, boxH: 300 })) }).result, 'FAIL');
  assert.equal(said({ fit: judge(pic({ boxW: 200, boxH: 200, fit: 'cover' })) }).result, 'WARN');
  assert.equal(said({ fit: judge(pic({ k: 2 })) }).result, 'WARN');
  assert.match(said({ fit: judge(pic({ k: 2 })) }).detail, /1 soft/);
});

test('verdict: when the rest poses could not be drawn the fit is not judged: SKIP with the reason, never a pass; a missing picture still fails', () => {
  const v = said({ fit: null, why: 'the piece threw during layout' });
  assert.equal(v.result, 'SKIP');
  assert.match(v.detail, /every <img> decoded/);
  assert.match(v.detail, /fit not measured: the piece threw during layout/);
  const m = said({ fit: null, why: 'the piece threw during layout', missing: ['gone.png'] });
  assert.equal(m.result, 'FAIL');
  assert.match(m.detail, /fit not measured/);
});

test('verdict: what was not judged is on the line: a declared crop, a plain source, a video, a picture at no rest pose', () => {
  const v = said({ fit: judge(pic({ boxW: 200, boxH: 200, fit: 'cover', crop: true }), pic({ id: 2, natW: 1, natH: 1, boxW: 600, boxH: 2 })), unseen: 2, videos: 1 });
  assert.equal(v.result, 'pass');
  assert.match(v.detail, /1 crop\(s\) declared with data-crop/);
  assert.match(v.detail, /1 picture\(s\) of 4 px or less a side: not judged/);
  assert.match(v.detail, /1 picture\(s\) measured at/, 'the tiny source is not one of the measured');
  assert.match(v.detail, /1 <video> element\(s\): not measured/);
  assert.match(v.detail, /2 picture element\(s\) on screen at no rest pose: not measured/);
});

test('a picture under a transform in depth is counted: its fit is judged, the transform in depth is not read', () => {
  const tilted = judge(pic({ depth: true }), pic({ id: 2 }));
  quiet(tilted);
  assert.equal(tilted.depth, 1);
  assert.equal(tilted.measured, 2, 'its fit is still measured');
  assert.equal(judge(pic({ depth: true, boxW: 300, boxH: 300 })).stretched.length, 1, 'a fill of another shape is stretched, tilted or not');
  assert.equal(judge(pic()).depth, 0);
  assert.equal(judge(pic(), pic({ where: 'close rest', depth: true })).depth, 1, 'one picture seen tilted at one rest is one');
  assert.equal(judge(pic({ depth: true }), pic({ where: 'close rest' })).depth, 1, 'tilted at an earlier rest and flat at the last: still one');
});

test('verdict: pictures under a transform in depth are counted on the line', () => {
  const v = said({ fit: judge(pic({ depth: true }), pic({ id: 2 })) });
  assert.equal(v.result, 'pass');
  assert.match(v.detail, /2 picture\(s\) measured at 3 rest pose\(s\)/);
  assert.match(v.detail, /1 picture\(s\) under a transform in depth: the fit is judged, the transform in depth is not read/);
  assert.doesNotMatch(said().detail, /under a transform in depth:/);
});

test('verdict: only tiny sources on screen: none is called measured, and the line does not say there is no picture', () => {
  const v = said({ fit: judge(pic({ natW: 1, natH: 1, boxW: 600, boxH: 2 }), pic({ id: 2, natW: 2, natH: 2, boxW: 40, boxH: 300 })) });
  assert.equal(v.result, 'pass');
  assert.match(v.detail, /2 picture\(s\) of 4 px or less a side: not judged/);
  assert.doesNotMatch(v.detail, /picture\(s\) measured/);
  assert.doesNotMatch(v.detail, /no <img> or <canvas>/);
});

test('verdict: the line ends with what the gate cannot see, item by item', () => {
  for (const v of [said(), said({ fit: judge(pic({ boxW: 300, boxH: 300 })) }), said({ fit: judge() })]) {
    assert.ok(v.detail.endsWith(`(limit: ${PICTURES_LIMIT})`), v.detail);
  }
  for (const item of [/at rest poses only/, /a zoom or a squash between them is not read/, /a transform in depth/, /a <video>/, /a CSS background image/, /an <image> inside an svg/, /an object-fit: none that cuts a picture/, /the rotate property/]) {
    assert.match(PICTURES_LIMIT, item);
  }
});

test('verdict: nothing to measure is said, not passed off as measured', () => {
  const v = said({ fit: judge() });
  assert.equal(v.result, 'pass');
  assert.match(v.detail, /nothing to measure/);
});

// ---- the recorder, on real pages ------------------------------------------------------------------------------------

const png = (w, h) => { const p = new pngjs.PNG({ width: w, height: h }); p.data.fill(180); return `data:image/png;base64,${pngjs.PNG.sync.write(p).toString('base64')}`; };
const SVG = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" viewBox="0 0 100 50"><rect width="100" height="50"/></svg>')}`;

const b = { browser: null, context: null };
before(async () => {
  b.browser = await chromium.launch();
  b.context = await b.browser.newContext({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 1 });
});
after(async () => { await b.browser?.close(); });

async function record(body) {
  const p = await b.context.newPage();
  await p.setContent(`<!doctype html><meta charset="utf-8"><style>*{margin:0;box-sizing:border-box}img,canvas{display:block}</style>${body}`);
  await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
  const first = await p.evaluate(recordPictures);
  const second = await p.evaluate(recordPictures);
  await p.close();
  assert.deepEqual(second.map((x) => x.id), first.map((x) => x.id), 'a picture keeps its id from one call to the next');
  return Object.fromEntries(first.map((x) => [x.what.match(/#([\w-]+)/)?.[1] ?? x.what, x]));
}

test('recorder: the picture\'s own pixels, the box it is drawn into (padding and border left out), and its fit', async () => {
  const r = await record(
    `<img id="a" alt="a shot" src="${png(200, 100)}" style="width:300px;height:300px">`
    + `<img id="b" src="${png(200, 100)}" style="width:300px;height:300px;object-fit:cover;padding:10px;border:5px solid">`
    + `<img id="c" src="${png(200, 100)}" style="width:333.5px;height:auto">`
    + `<canvas id="d" width="390" height="844" style="width:100px;height:100px;object-fit:contain"></canvas>`);
  assert.deepEqual([r.a.natW, r.a.natH, r.a.boxW, r.a.boxH, r.a.fit], [200, 100, 300, 300, 'fill']);
  assert.match(r.a.what, /^img#a "a shot"$/);
  assert.deepEqual([r.b.boxW, r.b.boxH, r.b.fit], [270, 270, 'cover']);
  assert.deepEqual([r.c.boxW, r.c.boxH], [333.5, 166.75], 'sizes are not rounded to whole pixels');
  assert.deepEqual([r.d.natW, r.d.natH, r.d.boxW, r.d.boxH, r.d.fit], [390, 844, 100, 100, 'contain']);
  assert.match(r.d.what, /^canvas#d$/);
});

test('recorder: a scale on the picture or above it is read as the size it adds; a turn adds none', async () => {
  const r = await record(
    `<div style="scale:2;transform-origin:0 0"><img id="a" src="${png(40, 20)}"></div>`
    + `<div style="transform:scale(1.5);transform-origin:0 0"><div style="scale:2"><img id="b" src="${png(40, 20)}"></div></div>`
    + `<div style="transform:rotate(30deg)"><img id="c" src="${png(40, 20)}"></div>`
    + `<img id="d" src="${png(40, 20)}" style="scale:0.5">`
    + `<div style="zoom:2"><img id="e" src="${png(40, 20)}"></div>`);
  const k = (x) => Math.round(x.k * 1000) / 1000;
  assert.deepEqual([k(r.a), k(r.b), k(r.c), k(r.d)], [2, 3, 1, 0.5]);
  assert.equal(Math.round(r.e.k * r.e.boxW), 80, 'zoom: 40 px drawn 80 wide, whichever of the two numbers carries it');
});

test('recorder: a vector source is marked, a declared crop is marked, and a picture not laid out is not recorded', async () => {
  const r = await record(
    `<img id="v" src="${SVG}" style="width:400px;height:200px">`
    + `<img id="p" src="${png(40, 20)}">`
    + `<img id="own" data-crop src="${png(40, 20)}">`
    + `<div data-crop><img id="above" src="${png(40, 20)}"></div>`
    + `<div data-bleed><img id="bled" data-bleed src="${png(40, 20)}"></div>`
    + `<img id="gone" src="${png(40, 20)}" style="display:none">`);
  assert.deepEqual([r.v.vector, r.p.vector], [true, false]);
  assert.deepEqual([r.p.crop, r.own.crop, r.above.crop, r.bled.crop], [false, true, false, false], 'the mark is on the picture itself, and data-bleed is not it');
  assert.equal(r.gone, undefined);
});

test('recorder and judge together: a stretched picture, a cropped one and a soft one on a real page', async () => {
  const r = await record(
    `<img id="stretched" src="${png(200, 100)}" style="width:150px;height:150px">`
    + `<img id="cropped" src="${png(200, 100)}" style="width:150px;height:150px;object-fit:cover">`
    + `<img id="soft" src="${png(200, 100)}" style="width:500px;height:250px">`
    + `<img id="fine" src="${png(200, 100)}" style="width:100px;height:50px">`);
  const j = judgePictures(Object.values(r).map((x) => ({ ...x, where: 'the page' })));
  assert.equal(j.measured, 4);
  assert.deepEqual(j.stretched.map((f) => f.what), ['img#stretched']);
  assert.deepEqual(j.cropped.map((f) => f.what), ['img#cropped']);
  assert.deepEqual(j.soft.map((f) => f.what), ['img#soft']);
});

test('recorder: a transform that scales one axis more than the other is read as a squash; a uniform scale and a turn in the plane are not', async () => {
  const r = await record(
    `<img id="x" src="${png(40, 20)}" style="transform:scaleX(1.6)">`
    + `<img id="p" src="${png(40, 20)}" style="scale:1.6 1">`
    + `<div style="transform:rotate(30deg)"><img id="turned" src="${png(40, 20)}" style="transform:scale(1, 0.5)"></div>`
    + `<img id="even" src="${png(40, 20)}" style="transform:scale(2)">`
    + `<img id="turn" src="${png(40, 20)}" style="transform:rotate(30deg) scale(1.2)">`
    + `<img id="none" src="${png(40, 20)}">`);
  const sq = (x) => Math.round(x.squash * 1000) / 1000, k = (x) => Math.round(x.k * 1000) / 1000;
  assert.deepEqual([sq(r.x), sq(r.p), sq(r.turned)], [0.6, 0.6, 1]);
  assert.deepEqual([sq(r.even), sq(r.turn), sq(r.none)], [0, 0, 0]);
  assert.deepEqual([k(r.x), k(r.turned), k(r.even), k(r.turn)], [1.6, 1, 2, 1.2], 'soft is judged by the axis that is enlarged most');
});

test('recorder: a turn in depth (a tilted device) is not read as a squash, and is marked', async () => {
  const r = await record(
    `<div style="perspective:800px"><div style="transform:rotateY(60deg)"><img id="tilted" src="${png(40, 20)}"></div></div>`
    + `<img id="flat" src="${png(40, 20)}">`);
  assert.equal(Math.round(r.tilted.squash * 1000), 0);
  assert.deepEqual([r.tilted.depth, r.flat.depth], [true, false]);
});

test('recorder: a <video> is not recorded, and neither is a picture under visibility: hidden; a vector source with a query string is a vector', async () => {
  const r = await record(
    `<video id="clip" width="300" height="100"></video>`
    + `<div style="visibility:hidden"><img id="hidden" src="${png(40, 20)}"></div>`
    + `<img id="seen" src="${png(40, 20)}">`
    + `<img id="vq" src="shape.svg?v=2" width="40" height="20">`);
  assert.equal(r.clip, undefined);
  assert.equal(r.hidden, undefined);
  assert.equal(r.seen.vector, false);
  assert.equal(r.vq.vector, true);
});

test('recorder and judge together: a squashed picture is found on a real page, a zoomed one is not called stretched', async () => {
  const r = await record(
    `<img id="squashed" src="${png(200, 100)}" style="width:100px;height:50px;transform:scaleX(1.5)">`
    + `<img id="zoomed" src="${png(200, 100)}" style="width:100px;height:50px;transform:scale(1.4)">`
    + `<img id="rule" src="${png(1, 1)}" style="width:300px;height:2px">`);
  const j = judgePictures(Object.values(r).map((x) => ({ ...x, where: 'the page' })));
  assert.deepEqual(j.stretched.map((f) => f.what), ['img#squashed']);
  assert.deepEqual(j.soft, []);
  assert.equal(j.plain, 1);
});
