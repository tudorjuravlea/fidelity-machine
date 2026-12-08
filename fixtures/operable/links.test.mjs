// operability-core on links that lead nowhere (CONTRACT.md §Invocation contract, operability-audit.mjs).
// A placeholder href and a link to a file that is not in the lock's folder are `dead-link`; a
// same-page fragment that names no element is a `broken-reference`, like every other reference to
// a missing id. The rule says a thing only where it can prove it: every case that ends "is quiet"
// below is a page that may well work. In its own file so the planted-break list beside it runs
// in seconds: fixtures/operable/links.mutations.mjs.
//   node --test "fixtures/operable/*.test.mjs"
// Needs the pinned Chromium (npx playwright install chromium), like render.mjs itself.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { auditPage, judgeOperability, probeClickListeners } from '../../scripts/operability-core.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const b = { browser: null, context: null };

before(async () => {
  b.browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  b.context = await b.browser.newContext({ viewport: { width: 720, height: 640 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await b.context.addInitScript(probeClickListeners);
});
after(async () => { await b.browser?.close(); });

// `file` may end in a ?query the fixture reads. `root` is the folder a lock would sit in.
// Only the two whole-page cases run every pass; a link is read the same with or without them.
const LINKS_ONLY = { contrast: false, motion: false, targets: false };
async function audit(file, { prepare, wait = false, root = HERE, every = false, ...opts } = {}) {
  const page = await b.context.newPage();
  try {
    const [name, query = ''] = file.split('?');
    await page.goto(pathToFileURL(path.isAbsolute(name) ? name : path.join(HERE, name)).href + (query && `?${query}`), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    if (wait) { await page.waitForSelector('[data-render-ready]', { state: 'attached' }); await page.mouse.move(5, 5); }
    if (prepare) await page.evaluate(prepare);
    return await auditPage(page, { patterns: false, root, ...(every ? {} : LINKS_ONLY), ...opts });
  } finally {
    await page.close();
  }
}
const of = (r, rule) => r.findings.filter((f) => f.rule === rule);
const lines = (r) => r.findings.map((f) => `${f.level} ${f.message}`);
const ids = (r, rule) => of(r, rule).map((f) => f.element.match(/#[\w-]+/)?.[0]).sort();
const ours = (r) => [...ids(r, 'dead-link'), ...ids(r, 'broken-reference')].sort();
const BAD = ['#bare', '#blank', '#caps', '#empty', '#enabled', '#enc', '#file', '#fileq', '#frag', '#hash', '#named', '#semi', '#spaced', '#void'];

// ---------------------------------------------------------------- what is found

test('dead-link: "#", an empty href, one of spaces and a javascript: href that runs nothing are each named, as ERRORs', async () => {
  const r = await audit('dead-link.bad.html');
  const placeholders = of(r, 'dead-link').filter((f) => f.evidence.kind === 'placeholder');
  assert.deepEqual(placeholders.map((f) => `${f.element.match(/#[\w-]+/)[0]} ${JSON.stringify(f.evidence.href)}`).sort(),
    ['#bare "javascript:"', '#blank ""', '#caps "JavaScript:void(0)"', '#empty ""', '#enabled "#"', '#hash "#"', '#semi "javascript:;"', '#spaced "javascript:void 0"', '#void "javascript:void(0)"'], JSON.stringify(lines(r)));
  assert.ok(placeholders.every((f) => f.level === 'ERROR'));
  assert.ok(placeholders[0].message.startsWith(`dead-link: ${placeholders[0].element} `), 'the message leads with the rule and the element');
  assert.match(placeholders[0].message, /href="#"/);
});

test('dead-link: a link to a file that is not in the lock\'s folder is named with the href as written, with or without a query', async () => {
  const r = await audit('dead-link.bad.html');
  const files = of(r, 'dead-link').filter((f) => f.evidence.kind === 'file');
  assert.deepEqual(files.map((f) => [f.level, f.element.match(/#[\w-]+/)[0], f.evidence.href]), [['ERROR', '#file', 'no-such-screen.html'], ['ERROR', '#fileq', 'no-such-screen.html?tab=2#top']], JSON.stringify(lines(r)));
  assert.match(files[0].message, /names a file that is not in the lock's folder: href="no-such-screen\.html"/);
  const relative = await audit('dead-link.bad.html', { root: path.relative(process.cwd(), HERE) || '.' });
  assert.equal(of(relative, 'dead-link').filter((f) => f.evidence.kind === 'file').length, 2, 'a lock folder named from where the command runs is the same folder');
});

test('broken-reference: a same-page fragment that names no element is an ERROR in the words of the other references', async () => {
  const r = await audit('dead-link.bad.html');
  const hits = of(r, 'broken-reference');
  assert.deepEqual(hits.map((f) => `${f.level} ${f.evidence.attr}=${f.evidence.id}`).sort(), ['ERROR href=missing', 'ERROR href=q', 'ERROR href=se%20ction'], JSON.stringify(lines(r)));
  assert.match(hits.find((f) => f.evidence.id === 'missing').message, /^broken-reference: a#frag "the details" points at an id that is not in the document: href="#missing"/);
});

test('the bad page has nothing else wrong with it, and every link on it was counted', async () => {
  const r = await audit('dead-link.bad.html', { every: true });
  assert.deepEqual([...new Set(r.findings.map((f) => f.rule))].sort(), ['broken-reference', 'dead-link']);
  assert.deepEqual(ours(r), BAD, JSON.stringify(lines(r)));
  assert.equal(r.checked.links, 14);
  assert.equal(r.checked.references, 3, 'the three fragments are id references');
  assert.deepEqual(r.deferred, []);
});

// ---------------------------------------------------------------- what is left alone

test('the good page is quiet for every rule', async () => {
  const r = await audit('dead-link.good.html', { every: true });
  assert.deepEqual(lines(r), []);
  assert.deepEqual(r.deferred, []);
  assert.equal(r.checked.links, 32, 'the disabled link, the one that says it is a button and the two that are not shown are not links to judge');
  assert.deepEqual(r.manual.filter((m) => /were not read/.test(m)).map((m) => m.split(' ')[0]), ['2'], 'the two files outside this folder, and no address that is a server\'s or another machine\'s');
  assert.equal(r.checked.references, 8, '#main, #top, #TOP, #legacy, three ids with an accent or a percent sign and the fragment a script answers; a fragment shaped like a route is no id');
});

// Each of these is one link of the good page made into the thing the rule does report, so that
// what keeps the good page quiet is that link's own reason and nothing else on the page.
for (const [why, id, href, found] of [
  ['an id is looked up as written before it is decoded', 'percent', '#a%20c', 'a%20c'],
  ['a fragment with a slash is a route, not an id', 'r-slash', '#settings', 'settings'],
  ['a fragment with ! is a route', 'r-bang', '#about', 'about'],
  ['a fragment with = is a parameter', 'r-equals', '#tab-2', 'tab-2'],
  ['a fragment with ? is a query', 'r-question', '#q-1', 'q-1'],
  ['a text directive is the browser\'s own', 'r-text', '#text-content', 'text-content'],
  ['this page under another query is another address', 'other-view', '#nowhere', 'nowhere'],
]) {
  test(`quiet: ${why} (the same link with a plain fragment is found)`, async () => {
    const r = await audit('dead-link.good.html', { maxStops: 1, prepare: `document.getElementById('${id}').setAttribute('href', '${href}')` });
    assert.deepEqual(of(r, 'broken-reference').map((f) => f.evidence.id), [found], JSON.stringify(lines(r)));
  });
}
for (const [why, id] of [
  ['a path from the root is a server\'s business', 's-root-file'],
  ['a path with no extension is a server\'s business', 's-bare'],
  ['a folder is a server\'s business', 's-folder'],
  ['an extension that is no document is not read', 's-ext'],
  ['an address that names another machine is not a file here', 's-host'],
  ['a file outside the lock\'s folder is not read, missing or not', 'up-gone'],
  ['a name beyond plain letters is not compared', 'accent'],
]) {
  test(`quiet: ${why} (the same link to a missing page beside this one is found)`, async () => {
    const r = await audit('dead-link.good.html', { maxStops: 1, prepare: `document.getElementById('${id}').setAttribute('href', 'no-such-page.html')` });
    assert.deepEqual(ids(r, 'dead-link'), [`#${id}`], JSON.stringify(lines(r)));
  });
}

test('quiet: a link that is not rendered (shown, the same two links are found)', async () => {
  const r = await audit('dead-link.good.html', { maxStops: 1, prepare: () => { document.querySelector('p[hidden]').hidden = false; } });
  assert.deepEqual(ours(r), ['#unseen', '#unseen-frag']);
});

test('quiet: a file that is there, with a fragment and with a query; without a lock folder no file is read at all', async () => {
  const gone = await audit('dead-link.good.html', { maxStops: 1, prepare: () => { for (const a of document.querySelectorAll('a[href^="no-controls.html"]')) a.setAttribute('href', a.getAttribute('href').replace('no-controls', 'no-such')); } });
  assert.equal(of(gone, 'dead-link').length, 3, 'all three addresses of that file are read');
  const rootless = await audit('dead-link.bad.html', { root: null });
  assert.deepEqual(of(rootless, 'dead-link').filter((f) => f.evidence.kind === 'file'), []);
  assert.ok(rootless.manual.some((m) => /^2 link\(s\) to a file were not read/.test(m)), JSON.stringify(rootless.manual));
});

test('a file is compared letter for letter, on any disk, and only an .html, .htm or .pdf is read', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'operable-links-'));
  try {
    mkdirSync(path.join(dir, 'Docs'));
    for (const name of ['exists.html', 'old.htm', 'terms.pdf', path.join('Docs', 'guide.html')]) writeFileSync(path.join(dir, name), '<!DOCTYPE html><title>there</title>');
    const hrefs = ['exists.html', 'old.htm', 'terms.pdf', 'Docs/guide.html', 'Docs//guide.html', './Docs/../exists.html', 'Exists.html', 'docs/guide.html', 'old.HTM', 'gone.htm', 'gone.pdf', 'exists.html/deeper.html', 'Docs-old/gone.html', 'gone.txt'];
    writeFileSync(path.join(dir, 'page.html'), `<!DOCTYPE html><html lang="en"><title>links</title><body><p>${hrefs.map((h, i) => `<a id="l${i}" href="${h}">link ${i}</a>`).join(' ')}</p></body></html>`);
    const r = await audit(path.join(dir, 'page.html'), { root: dir });
    assert.deepEqual(of(r, 'dead-link').map((f) => f.evidence.href), ['Exists.html', 'docs/guide.html', 'old.HTM', 'gone.htm', 'gone.pdf', 'exists.html/deeper.html', 'Docs-old/gone.html'], JSON.stringify(lines(r)));
    const above = await audit(path.join(dir, 'page.html'), { root: path.join(dir, 'Docs') });
    assert.deepEqual(of(above, 'dead-link'), [], 'the page sits above this folder: a link that leaves it is not read, missing or not, and a folder whose name only starts the same is outside it');
    assert.ok(above.manual.some((m) => /^11 link\(s\) to a file were not read/.test(m)), JSON.stringify(above.manual));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- a script may answer

test('decision: a placeholder href on a link with its own click listener is a button written as a link, and is quiet', async () => {
  const bare = await audit('dead-link.good.html', { maxStops: 1, prepare: () => {
    const own = document.getElementById('own');
    own.replaceWith(own.cloneNode(true));   // the copy has no listener
  } });
  assert.deepEqual(ids(bare, 'dead-link'), ['#own'], 'the same link without its listener is dead');
  const inline = await audit('dead-link.good.html', { maxStops: 1, prepare: () => document.querySelector('a[onclick][href="#"]').removeAttribute('onclick') });
  assert.equal(of(inline, 'dead-link').length, 1, 'and so is the one with an inline handler, without it');
});

test('decision: a fragment that names nothing is quiet on a link whose own click a script answers', async () => {
  const bare = await audit('dead-link.good.html', { maxStops: 1, prepare: () => document.getElementById('tab').removeAttribute('onclick') });
  assert.deepEqual(of(bare, 'broken-reference').map((f) => f.evidence.id), ['panel-two']);
});

test('decision: a javascript: href that calls something is a handler, not a dead end', async () => {
  const r = await audit('dead-link.good.html', { maxStops: 1, prepare: () => {
    for (const a of document.querySelectorAll('a[href^="javascript:"]')) a.setAttribute('href', 'javascript:void 0;');
  } });
  assert.equal(of(r, 'dead-link').length, 1, JSON.stringify(lines(r)));
  assert.equal(of(r, 'dead-link')[0].evidence.href, 'javascript:void 0;');
});

test('decision: a link under a container that listens for clicks is not judged, and the report counts it: not a finding, not exit 6', async () => {
  const r = await audit('dead-link.delegated.html');
  assert.deepEqual(ours(r), ['#three'], 'the link outside the container is judged as usual');
  assert.deepEqual(r.deferred, [], 'a listener above a link is common and is no reason to stop a run');
  assert.ok(r.manual.some((m) => /^2 link\(s\) that lead nowhere by their address sit under a click listener \(the first: a#one "one", under nav#nav\)/.test(m)), JSON.stringify(r.manual));
  const plain = await audit('dead-link.bad.html');
  assert.ok(!plain.manual.some((m) => /under a click listener \(/.test(m)), 'a page with no such link does not carry the note');
});

for (const [where, file, prepare] of [
  ['a listener the page puts on its document', 'dead-link.document.html'],
  ['a listener the page puts on its window', 'dead-link.document.html?on=window'],
  ['a listener the page adds with no stack to read', 'dead-link.document.html?stack=0'],
  ['window.onclick', 'dead-link.bad.html', () => { window.onclick = () => {}; }],
  ['document.onclick', 'dead-link.bad.html', () => { document.onclick = () => {}; }],
]) {
  test(`${where} puts every link of the page under it: none is judged, none stops the run`, async () => {
    const r = await audit(file, { prepare });
    assert.deepEqual(ours(r), [], JSON.stringify(lines(r)));
    assert.deepEqual(r.deferred, []);
    assert.ok(r.manual.some((m) => /sit under a click listener \(the first: .*, under the document\)/.test(m)), JSON.stringify(r.manual));
  });
}

test('the driver\'s own click listener on the window is not the page\'s: after a selector wait a dead link is still a finding', async () => {
  const r = await audit('dead-link.bad.html', { wait: true });
  assert.deepEqual(ours(r), BAD, JSON.stringify(lines(r)));
});

for (const [where, file, prepare] of [
  ['a hashchange listener', 'dead-link.routes.html'],
  ['a popstate listener', 'dead-link.routes.html?on=popstate'],
  ['window.onhashchange', 'dead-link.routes.html?on=none', () => { window.onhashchange = () => {}; }],
  ['window.onpopstate', 'dead-link.routes.html?on=none', () => { window.onpopstate = () => {}; }],
]) {
  test(`on a page with ${where}, "#" and a fragment are routes: not findings, and the report counts them`, async () => {
    const r = await audit(file, { prepare });
    assert.deepEqual(ours(r), ['#to-empty', '#to-nothing'], 'an empty href and a javascript: href are no route');
    assert.deepEqual(r.deferred, []);
    assert.ok(r.manual.some((m) => /^2 same-page link\(s\) .* a router/.test(m)), JSON.stringify(r.manual));
  });
}

test('with no router, "#" and a plain fragment that names nothing are findings, and a fragment shaped like a route says nothing', async () => {
  const r = await audit('dead-link.routes.html?on=none');
  assert.deepEqual(ours(r), ['#to-billing', '#to-empty', '#to-home', '#to-nothing']);
  assert.ok(!r.manual.some((m) => /a router/.test(m)), 'a page with no router does not carry the note');
  for (const on of ['hashchange', 'popstate']) {
    const elsewhere = await audit(`dead-link.routes.html?at=document&on=${on}`);
    assert.equal(ours(elsewhere).length, 4, `${on} is the window's: a listener for it on the document hears nothing`);
  }
});

test('under a <base> every relative address is another page\'s: only what runs nothing is left to find, and no file is read', async () => {
  const r = await audit('dead-link.bad.html', { prepare: () => { document.head.insertAdjacentHTML('beforeend', '<base href="https://example.com/app/">'); } });
  assert.deepEqual(ours(r), ['#bare', '#caps', '#semi', '#spaced', '#void'], JSON.stringify(lines(r)));
  assert.ok(!r.manual.some((m) => /were not read/.test(m)), 'an address over the network is no file, read or unread');
});

test('under a <base> that names a file on another machine no file is read, and the audit goes on', async () => {
  const r = await audit('dead-link.bad.html', { prepare: () => { document.head.insertAdjacentHTML('beforeend', '<base href="file://elsewhere.example.invalid/app/">'); } });
  assert.deepEqual(ours(r), ['#bare', '#caps', '#semi', '#spaced', '#void'], JSON.stringify(lines(r)));
  assert.ok(r.manual.some((m) => /^2 link\(s\) to a file were not read/.test(m)), JSON.stringify(r.manual));
});

test('a link drawn inside an SVG is not an HTML link and is not read', async () => {
  const r = await audit('dead-link.bad.html', { prepare: () => { document.body.insertAdjacentHTML('beforeend', '<svg width="80" height="20"><a href="#"><text y="14">drawn</text></a></svg>'); } });
  assert.deepEqual(of(r, 'dead-link').length + of(r, 'broken-reference').length, 14, JSON.stringify(lines(r)));
  assert.equal(r.checked.links, 14);
});

test('data-operable-ignore keeps a link out of it', async () => {
  const r = await audit('dead-link.bad.html', { prepare: () => document.body.setAttribute('data-operable-ignore', '') });
  assert.deepEqual(lines(r), []);
  assert.equal(r.checked.links, 0);
});

// A lock may sit beside the page or in a folder above it: both are read.
test('every .good page of this folder and of the layout folder, and the golden screen, is free of both findings, wherever the lock sits', async () => {
  const pages = [path.join(HERE, '..', 'golden', 'screen-home.html')];
  for (const dir of [HERE, path.join(HERE, '..', 'layout')]) for (const name of readdirSync(dir)) if (name.endsWith('.good.html')) pages.push(path.join(dir, name));
  assert.ok(pages.length > 30, `${pages.length} pages`);
  const dirty = [];
  for (const page of pages) for (const root of [path.dirname(page), path.join(HERE, '..')]) {
    const r = await audit(page, { root, contrast: false, motion: false, targets: false, maxStops: 1 });
    const hits = [...of(r, 'dead-link'), ...of(r, 'broken-reference').filter((f) => f.evidence.attr === 'href')];
    if (hits.length) dirty.push(`${path.basename(page)} under ${path.basename(root)}: ${hits.map((f) => f.message).join(' | ')}`);
  }
  assert.deepEqual(dirty, []);
});

// ---------------------------------------------------------------- the judge alone

const facts = (links, over = {}) => ({ controls: [], references: [], referenceCount: 0, stops: [], walk: { stops: 0, truncated: false }, links, linkCount: links.length, ...over });
const link = (over = {}) => ({ desc: 'a "Pricing"', kind: 'placeholder', href: '#', handled: false, above: null, ...over });
const rules = (r) => r.findings.map((f) => `${f.level} ${f.rule}`);

test('judge: the three kinds, each at its level and under its rule', () => {
  const r = judgeOperability(facts([link(), link({ kind: 'file', href: 'gone.html', missing: true }), link({ kind: 'fragment', href: '#x', id: 'x' })]));
  assert.deepEqual(rules(r), ['ERROR dead-link', 'ERROR dead-link', 'ERROR broken-reference']);
  assert.deepEqual(r.findings.map((f) => f.evidence), [{ href: '#', kind: 'placeholder' }, { href: 'gone.html', kind: 'file' }, { attr: 'href', id: 'x' }]);
  assert.equal(r.checked.links, 3);
});

test('judge: a file link is a finding only when the disk was read and the file is not there; one that was not read is counted', () => {
  assert.deepEqual(judgeOperability(facts([link({ kind: 'file', href: 'there.html', missing: false })])).findings, []);
  const unread = judgeOperability(facts([link({ kind: 'file', href: 'unread.html' })]));
  assert.deepEqual(unread.findings, [], 'not looked at is not missing');
  assert.ok(unread.manual.some((m) => /^1 link\(s\) to a file were not read/.test(m)));
  assert.ok(!judgeOperability(facts([link({ kind: 'file', href: 'there.html', missing: false })])).manual.some((m) => /were not read/.test(m)));
});

test('judge: its own listener silences any kind; a listener above it leaves it unjudged; a router excuses "#" and fragments only', () => {
  const kinds = [link(), link({ kind: 'file', href: 'gone.html', missing: true }), link({ kind: 'fragment', href: '#x', id: 'x' })];
  const handled = judgeOperability(facts(kinds.map((l) => ({ ...l, handled: true }))));
  assert.deepEqual([handled.findings, handled.deferred], [[], []]);
  assert.ok(!handled.manual.some((m) => /under a click listener \(|a router/.test(m)), 'a link a script answers is nobody\'s open question');
  const above = judgeOperability(facts(kinds.map((l) => ({ ...l, above: 'div#root' }))));
  assert.deepEqual([above.findings, above.deferred], [[], []]);
  assert.ok(above.manual.some((m) => /^3 link\(s\) .* \(the first: a "Pricing", under div#root\)/.test(m)), JSON.stringify(above.manual));
  const routed = judgeOperability(facts([...kinds, link({ href: '' }), link({ href: 'javascript:;' })], { routes: true }));
  assert.deepEqual(routed.findings.map((f) => f.evidence.href), ['gone.html', '', 'javascript:;']);
  assert.ok(routed.manual.some((m) => /^2 same-page link\(s\)/.test(m)));
});

test('judge: its own listener wins over one above it, and a router over a listener above', () => {
  const r = judgeOperability(facts([link({ handled: true, above: 'nav' }), link({ kind: 'fragment', href: '#x', id: 'x', above: 'nav' })], { routes: true }));
  assert.deepEqual([r.findings, r.deferred], [[], []]);
  assert.ok(r.manual.some((m) => /^1 same-page link\(s\)/.test(m)) && !r.manual.some((m) => /under a click listener \(/.test(m)));
});

test('judge: the links that were read and not judged are counted, by cause, where a verdict line can show them', () => {
  const none = judgeOperability(facts([link(), link({ handled: true })]));
  assert.deepEqual(none.checked.linksNotJudged, { listener: 0, router: 0, file: 0 });
  const some = judgeOperability(facts([link({ href: '', above: 'the document' }), link({ href: 'javascript:;', above: 'the document' }), link({ kind: 'fragment', href: '#x', id: 'x' }), link({ kind: 'file', href: 'unread.html' })], { routes: true }));
  assert.deepEqual(some.checked.linksNotJudged, { listener: 2, router: 1, file: 1 });
});

test('judge: a report always says how far a link is followed', () => {
  const r = judgeOperability(facts([]));
  assert.ok(r.manual.some((m) => /a link over http/.test(m)), JSON.stringify(r.manual));
});
