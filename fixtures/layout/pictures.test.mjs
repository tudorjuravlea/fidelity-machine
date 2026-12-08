// layout-audit-core's picture rule on real pages (CONTRACT.md §Invocation contract, layout-audit.mjs).
// A picture the page shows and the browser could not draw (a wrong path, an empty file) is
// `picture-missing`. In its own file so the planted-break list beside it runs in seconds:
// fixtures/layout/pictures.mutations.mjs. No request leaves the machine: every http(s) request
// a page makes is answered or refused here, and the page's own origin is a made-up host answered
// here too. The one picture that loads from a file is the golden screen's reference (the tree
// ships no other picture); the empty file is made where it is needed.
//   node --test "fixtures/layout/*.test.mjs"
// Needs the pinned Chromium (npx playwright install chromium), like render.mjs itself.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { auditLayout } from '../../scripts/layout-audit-core.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, '..', '..', 'scripts');
const PICTURE = path.join(HERE, '..', 'golden', 'reference', 'home.png');
const DOT = readFileSync(PICTURE);
const OWN = 'http://screen.example.invalid';
const ctx = { browser: null, page: null, asked: [], html: '' };

before(async () => {
  ctx.browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  ctx.page = await ctx.browser.newPage({ viewport: { width: 720, height: 640 } });
  // Another origin, without a network: one address answers with a picture, every other is refused.
  // /slow.png is never answered at all.
  // The page's own origin: /page is the page, /there.png a picture, /never.png is never answered,
  // /late-gone.png is refused after most of a second, and anything else is not found.
  await ctx.page.route(/^https?:/, (route) => {
    const url = route.request().url();
    ctx.asked.push(url);
    if (url.startsWith(OWN)) {
      if (url === `${OWN}/page`) return route.fulfill({ contentType: 'text/html', body: ctx.html });
      if (url.endsWith('/there.png')) return route.fulfill({ contentType: 'image/png', body: DOT });
      if (url.endsWith('/never.png')) return undefined;
      const gone = () => route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
      return url.endsWith('/late-gone.png') ? void setTimeout(gone, 700) : gone();
    }
    if (url.endsWith('/slow.png')) return undefined;
    return url.endsWith('/arrived.png') ? route.fulfill({ contentType: 'image/png', body: DOT }) : route.abort('blockedbyclient');
  });
});
after(async () => { await ctx.browser?.close(); });

async function open(file) {
  ctx.asked.length = 0;
  await ctx.page.goto(file === OWN ? `${OWN}/page` : pathToFileURL(path.isAbsolute(file) ? file : path.join(HERE, file)).href, { waitUntil: 'load' });
  await ctx.page.evaluate(() => document.fonts.ready);
}
// A page served by its own origin, with `body` in it; then as auditDuring.
async function auditOwn(body, change = () => {}) {
  ctx.html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>own origin</title><style>body{margin:24px;font:14px/20px Arial,sans-serif;color:#222;background:#fff}img,div{display:block;margin:8px 0}</style></head><body><p>Served, not opened from a file.</p>${body}</body></html>`;
  return auditDuring(OWN, change);
}
async function audit(file, prepare) {
  await open(file);
  if (prepare) await ctx.page.evaluate(prepare);
  return ctx.page.evaluate(auditLayout, {});
}
// The change and the audit in one turn of the page: a picture the change asks for is still
// loading when the audit starts.
async function auditDuring(file, change) {
  await open(file);
  return ctx.page.evaluate(`(async () => { (${change})(); return (${auditLayout})({}); })()`);
}
const hits = (r) => r.findings.filter((f) => f.rule === 'picture-missing');
const about = (r, id) => hits(r).find((f) => f.element.includes(`#${id}`));

test('picture-missing: a wrong path, an empty file, a chosen source, a srcset, one faded out, an SVG image, a background, the second of two layers and a broken inline picture are each found', async () => {
  const r = await audit('picture-missing.bad.html');
  assert.deepEqual(hits(r).map((f) => `${f.level} ${f.evidence.via} ${f.evidence.url} x${f.evidence.count}`).sort(), [
    'ERROR background data:image/png;base64,AAAAAAAAAAAAAAAAAA… (110 characters) x1',
    'ERROR background pictures/no-such-bg.png x1',
    'ERROR background pictures/no-such-second.png x1',
    'ERROR background pictures/no-such-tile.png x2',
    'ERROR img pictures/empty.png x1',
    'ERROR img pictures/no-such-1x.png x1',
    'ERROR img pictures/no-such-faded.png x1',
    'ERROR img pictures/no-such-wide.png x1',
    'ERROR img pictures/no-such.png x1',
    'ERROR svg image pictures/no-such-in-svg.png x1',
  ], JSON.stringify(hits(r).map((f) => f.message)));
  assert.equal(r.checked.pictures, 12, 'twelve places: the tile twice, and both layers of the one with two');
  assert.deepEqual(r.deferred, []);
});

test('picture-missing: the finding names the element, the address as the way there from the page and how many places show it', async () => {
  const r = await audit('picture-missing.bad.html');
  assert.match(about(r, 'wrong-path').message, /^picture-missing: img#wrong-path shows a picture that did not load: pictures\/no-such\.png \(1 place\)/);
  assert.match(about(r, 'tile-a').message, /pictures\/no-such-tile\.png \(2 places\)/, 'one finding for the address, at the first element that shows it');
  assert.equal(about(r, 'tile-b'), undefined);
  assert.match(about(r, 'choice').message, /no-such-wide\.png/, 'the source the browser chose, not the fallback beside it');
  assert.match(about(r, 'faded').message, /no-such-faded\.png/, 'a picture at opacity 0 is one that waits to fade in: the one that failed is exactly the one that stays there');
  assert.match(about(r, 'layers').message, /no-such-second\.png/);
});

test('the good page is quiet: loaded pictures, an SVG with no size of its own, a fallback never chosen, hidden ones, an ignored one, an <img> with no address and a set of candidates', async () => {
  const r = await audit('picture-missing.good.html');
  assert.deepEqual(hits(r), [], JSON.stringify(hits(r).map((f) => f.message)));
  assert.deepEqual(r.deferred, []);
  assert.equal(r.checked.pictures, 6, 'four <img>, the SVG image and the background; nothing else on the page is a picture to judge');
  assert.ok(!r.manual.some((m) => /lazy picture|from another origin/.test(m)), 'a page with no lazy picture and none from another origin does not carry those notes');
});

test('every .good page of this folder and of the operable folder is free of the finding', async () => {
  const pages = [];
  for (const dir of [HERE, path.join(HERE, '..', 'operable')]) for (const name of readdirSync(dir)) if (name.endsWith('.good.html')) pages.push(path.join(dir, name));
  assert.ok(pages.length > 30, `${pages.length} pages`);
  const dirty = [];
  for (const page of pages) {
    const r = await audit(page);
    if (hits(r).length) dirty.push(`${path.basename(page)}: ${hits(r).map((f) => f.message).join(' | ')}`);
  }
  assert.deepEqual(dirty, []);
});

for (const [why, show, found] of [
  ['visibility:hidden keeps an <img> out', () => { document.getElementById('unseen').style.visibility = 'visible'; }, 'img pictures/no-such-unseen.png'],
  ['display:none keeps an SVG <image> out', () => { document.getElementById('vector-off').style.display = 'inline'; }, 'svg image pictures/no-such-off.png'],
  ['a set of candidates is not read', () => { document.getElementById('candidates').style.backgroundImage = 'url(pictures/no-such-candidate.png)'; }, 'background pictures/no-such-candidate.png'],
  ['an <img> with no address is not a picture that failed', () => { const img = document.getElementById('no-source'); img.src = img.dataset.src; }, 'img pictures/no-such-later.png'],
  ['an <img> with an empty address is not one either', () => { document.getElementById('empty-source').src = 'pictures/no-such-filled.png'; }, 'img pictures/no-such-filled.png'],
]) {
  test(`${why}: shown or given an address, the same one is found`, async () => {
    const r = await auditDuring('picture-missing.good.html', show);
    assert.deepEqual(hits(r).map((f) => `${f.evidence.via} ${f.evidence.url}`), [found]);
  });
}

test('the page\'s own background is read like any other, and data-layout-ignore on the body keeps it out', async () => {
  const paint = () => { document.body.style.backgroundImage = 'url(pictures/no-such-page.png)'; };
  const r = await auditDuring('picture-missing.good.html', paint);
  assert.deepEqual(hits(r).map((f) => `${f.element.split(' ')[0]} ${f.evidence.url}`), ['body pictures/no-such-page.png']);
  const ignored = await auditDuring('picture-missing.good.html', `() => { (${paint})(); document.body.setAttribute('data-layout-ignore', ''); }`);
  assert.deepEqual(hits(ignored), []);
});

test('a blob: picture: an <img> that could not draw it is found under its own address, and a background is not asked for again', async () => {
  const r = await audit('picture-missing.good.html', async () => {
    const blob = () => URL.createObjectURL(new Blob(['not a picture'], { type: 'image/png' }));
    const img = document.getElementById('png');
    await new Promise((done) => { img.onerror = done; img.src = blob(); });
    document.getElementById('gradient').style.backgroundImage = `url(${blob()})`;
  });
  assert.deepEqual(hits(r).map((f) => `${f.element.split(' ')[0]} ${f.evidence.via} ${f.evidence.url.slice(0, 10)} x${f.evidence.count}`), ['img#png img blob:file: x1'], 'a blob may be let go once drawn: asking for it again would say it is missing when it was shown');
});

test('a page served by its own origin: what that origin does not have is found, as an <img> and as a background', async () => {
  const r = await auditOwn('<img id="gone" src="/gone.png" width="40" height="40" alt="Logo"><img id="there" src="/there.png" width="40" height="40" alt="Logo"><div id="bg" style="width:60px;height:40px;background-image:url(/art/gone-bg.png)"></div>');
  assert.deepEqual(hits(r).map((f) => `${f.element.split(' ')[0]} ${f.evidence.via} ${f.evidence.url}`), ['img#gone img gone.png', 'div#bg background art/gone-bg.png']);
  assert.deepEqual(r.deferred, []);
  assert.equal(r.checked.pictures, 3);
  assert.ok(!r.manual.some((m) => /from another origin/.test(m)), 'nothing here is another origin\'s');
});

test('a background its own origin never answers is deferred after the wait, not passed and not found', { timeout: 20000 }, async () => {
  const r = await auditOwn('<div id="bg" style="width:60px;height:40px"></div>', () => { document.getElementById('bg').style.backgroundImage = 'url(/never.png)'; });
  assert.deepEqual(hits(r), []);
  assert.deepEqual(r.deferred, ['div#bg: a picture was still loading after 2 s']);
  assert.equal(r.checked.pictures, 0);
});

test('the wait is for every picture still loading, not for the first to answer', async () => {
  const r = await auditOwn('', () => {
    for (const name of ['gone', 'late-gone']) document.body.insertAdjacentHTML('beforeend', `<img id="${name}" src="/${name}.png" width="40" height="40" alt="Logo">`);
  });
  assert.deepEqual(hits(r).map((f) => f.evidence.url), ['gone.png', 'late-gone.png']);
  assert.deepEqual(r.deferred, []);
});

test('a picture outside the page\'s own folder is named by the way there from the page', async () => {
  const r = await auditDuring('picture-missing.good.html', () => document.getElementById('png').setAttribute('src', '../golden/reference/no-such.png'));
  assert.deepEqual(hits(r).map((f) => f.evidence.url), ['../golden/reference/no-such.png']);
});

test('data-layout-ignore is what keeps the ignored picture out, and display:none the hidden one', async () => {
  const r = await audit('picture-missing.good.html', () => {
    document.querySelector('[data-layout-ignore]').removeAttribute('data-layout-ignore');
    document.getElementById('hidden').style.display = 'block';
  });
  assert.deepEqual(hits(r).map((f) => f.evidence.url).sort(), ['pictures/no-such-hidden.png', 'pictures/no-such-ignored.png'], 'the background beside the hidden picture has no box to paint in and stays out');
});

test('a lazy picture below the fold that was never asked for is not a finding, and the report counts it', async () => {
  const r = await audit('picture-missing.lazy.html');
  assert.deepEqual(hits(r), []);
  assert.deepEqual(r.deferred, []);
  assert.equal(r.checked.pictures, 1, 'the lazy picture in view is waited for and judged');
  assert.ok(r.manual.some((m) => /^5 lazy picture\(s\) outside the frame/.test(m)), 'two below, one to the right, one to the left, one above: ' + JSON.stringify(r.manual));
  assert.deepEqual(ctx.asked, []);
});

test('a lazy picture in view with a wrong path is waited for and found like any other', async () => {
  const r = await auditDuring('picture-missing.lazy.html', () => document.getElementById('near').setAttribute('src', 'pictures/no-such-near.png'));
  assert.deepEqual(hits(r).map((f) => f.evidence.url), ['pictures/no-such-near.png']);
  assert.deepEqual(r.deferred, []);
});

test('a picture still loading when the audit starts is waited for, not judged early and not passed', async () => {
  const r = await auditDuring('picture-missing.good.html', () => {
    const late = new Image(40, 40);
    late.id = 'late';
    late.src = 'pictures/no-such-late.png';
    document.body.append(late);
  });
  assert.deepEqual(hits(r).map((f) => `${f.element} ${f.evidence.url}`), ['img#late pictures/no-such-late.png']);
  assert.deepEqual(r.deferred, []);
});

test('a picture that never answers is deferred after the wait: the run could not look, and says so', { timeout: 20000 }, async () => {
  const r = await auditDuring('picture-missing.good.html', () => {
    const slow = new Image(40, 40);
    slow.id = 'slow';
    slow.src = 'https://pictures.example.invalid/slow.png';
    document.body.append(slow);
  });
  assert.deepEqual(hits(r), []);
  assert.equal(r.deferred.length, 1, JSON.stringify(r.deferred));
  assert.equal(r.deferred[0], 'img#slow: a picture was still loading after 2 s');
  assert.equal(r.checked.pictures, 6, 'the picture that did not answer is not counted as judged');
});

test('the same address on two <img> and behind a third element is one finding that counts the three places', async () => {
  const r = await auditDuring('picture-missing.bad.html', () => {
    document.body.append(document.getElementById('wrong-path').cloneNode());
    document.getElementById('tile-b').style.backgroundImage = 'url(pictures/no-such.png)';
    document.getElementById('backdrop').style.backgroundImage = 'url(pictures/no-such-in-svg.png)';
  });
  assert.deepEqual(about(r, 'vector').evidence, { via: 'svg image', url: 'pictures/no-such-in-svg.png', count: 2 }, 'an address inside an SVG and the same one behind an element are one address');
  assert.equal(hits(r).filter((f) => f.evidence.url === 'pictures/no-such.png').length, 1);
  assert.deepEqual(about(r, 'wrong-path').evidence, { via: 'img', url: 'pictures/no-such.png', count: 3 });
  assert.equal(r.checked.pictures, 13);
});

test('a lazy picture below the fold that was asked for and failed is found: lazy is not an excuse once it was tried', async () => {
  const r = await audit('picture-missing.lazy.html', async () => {
    const img = document.getElementById('far-wrong');
    img.loading = 'eager';
    await new Promise((done) => { img.onerror = done; });
    img.loading = 'lazy';
  });
  assert.deepEqual(hits(r).map((f) => f.evidence.url), ['pictures/no-such-lazy.png']);
  assert.ok(r.manual.some((m) => /^4 lazy picture\(s\) outside the frame/.test(m)));
});

test('another origin: a picture that arrived is judged, one that did not is deferred, and what cannot be asked about is counted', async () => {
  const r = await audit('picture-missing.remote.html');
  assert.deepEqual(hits(r), [], 'a network that was away is not a finding against the screen');
  assert.equal(r.checked.pictures, 1, 'the one that arrived');
  assert.equal(r.deferred.length, 1, JSON.stringify(r.deferred));
  assert.match(r.deferred[0], /^img#away: a picture from another origin did not load \(https:\/\/pictures\.example\.invalid\/away\.png\)/);
  assert.ok(r.manual.some((m) => /^2 picture\(s\) from another origin/.test(m)), JSON.stringify(r.manual));
});

test('another origin is never asked a second time: the audit makes no request of its own there', async () => {
  await audit('picture-missing.remote.html');
  assert.deepEqual(ctx.asked.map((u) => u.split('/').pop()).sort(), ['arrived.png', 'away.png', 'backdrop.png', 'vector.png'], 'the page asked once for each; the audit asked for none');
});

// An address of another origin's is one however the page spells it: judged as the browser resolved it.
for (const [spelling, href] of [
  ['with no scheme', '//pictures.example.invalid/spelled.png'],
  ['with its scheme in capitals', 'HTTP://pictures.example.invalid/spelled.png'],
  ['with its host in capitals', 'http://PICTURES.example.invalid/spelled.png'],
]) {
  test(`another origin, written ${spelling}, inside an SVG: counted, not found, and not asked for a second time`, async () => {
    const r = await auditOwn(`<svg width="40" height="40" viewBox="0 0 40 40"><image id="vector" href="${href}" width="40" height="40"/></svg>`);
    assert.deepEqual(hits(r), [], JSON.stringify(hits(r).map((f) => f.message)));
    assert.ok(r.manual.some((m) => /^1 picture\(s\) from another origin/.test(m)), JSON.stringify(r.manual));
    assert.equal(ctx.asked.filter((u) => u.endsWith('/spelled.png')).length, 1, `the page asked once; the audit asked for none: ${ctx.asked.join(' ')}`);
    assert.equal(r.checked.pictures, 0);
  });
}

test('an SVG address no browser could ask for is not a picture that failed, and does not stop the audit', async () => {
  const r = await auditOwn('<svg width="40" height="40" viewBox="0 0 40 40"><image id="vector" href="http://[" width="40" height="40"/></svg><img id="gone" src="/gone.png" width="40" height="40" alt="Logo">');
  assert.deepEqual(hits(r).map((f) => f.evidence.url), ['gone.png']);
});

test('every report says what a picture is judged on', async () => {
  const r = await audit('picture-missing.good.html');
  assert.ok(r.manual.some((m) => /^A picture is judged only on having loaded/.test(m)), JSON.stringify(r.manual));
});

test('the golden screen is quiet', async () => {
  const r = await audit(path.join(HERE, '..', 'golden', 'screen-home.html'));
  assert.deepEqual(r.findings, [], JSON.stringify(r.findings));
  assert.deepEqual(r.deferred, []);
});

// ---------------------------------------------------------------- through render.mjs and the gate

// A throwaway tree laid out like this one: the page beside a pictures/ folder that holds one
// file of no bytes, the picture that loads where the page expects it, and the lock above both.
function gate(page) {
  const dir = mkdtempSync(path.join(tmpdir(), 'layout-pictures-'));
  try {
    mkdirSync(path.join(dir, 'layout', 'pictures'), { recursive: true });
    mkdirSync(path.join(dir, 'golden', 'reference'), { recursive: true });
    cpSync(PICTURE, path.join(dir, 'golden', 'reference', 'home.png'));
    writeFileSync(path.join(dir, 'layout', 'pictures', 'empty.png'), '');
    writeFileSync(path.join(dir, 'layout', 'screen.html'), readFileSync(path.join(HERE, page), 'utf8').replace('<html lang="en">', '<html lang="en" data-render-ready>'));
    const lock = path.join(dir, 'design-lock.json');
    writeFileSync(lock, JSON.stringify({ name: 'fixture', screens: [{ id: 'screen', mode: 'B2', url: 'layout/screen.html', captureWidth: 720, captureHeight: 640, dpr: 1, colorScheme: 'light' }] }));
    const render = spawnSync(process.execPath, [path.join(SCRIPTS, 'render.mjs'), '--lock', lock, '--screen', 'screen'], { encoding: 'utf8' });
    const judged = spawnSync(process.execPath, [path.join(SCRIPTS, 'layout-audit.mjs'), '--lock', lock, '--screen', 'screen'], { encoding: 'utf8' });
    return { render, judged };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('through render.mjs and layout-audit.mjs: a screen with a missing picture renders (exit 0) and fails the layout gate (exit 1)', () => {
  const { render, judged } = gate('picture-missing.bad.html');
  assert.equal(render.status, 0, render.stderr);
  assert.equal(judged.status, 1, judged.stdout + judged.stderr);
  assert.match(judged.stdout, /ERROR picture-missing: img#wrong-path shows a picture that did not load: pictures\/no-such\.png/);
  assert.match(judged.stdout, /ERROR picture-missing: img#zero-byte shows a picture that did not load: pictures\/empty\.png/, 'a file that is there with no bytes reads like one that is not there');
});

test('through render.mjs and layout-audit.mjs: the same gate passes the page whose pictures arrived', () => {
  const { render, judged } = gate('picture-missing.good.html');
  assert.equal(render.status, 0, render.stderr);
  assert.equal(judged.status, 0, judged.stdout + judged.stderr);
  assert.match(judged.stdout, /layout screen: PASS/);
});
