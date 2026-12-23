// Planted breaks for the layout audit's picture-missing rule.
//   node scripts/mutation-run.mjs fixtures/layout/pictures.mutations.mjs
// The suite named below must fail for every one. A break that no longer applies fails the run.
// Two edits have no break here because the answer stays the same and only the time changes:
// listening for `error` beside `load` while waiting, and skipping a background with no url( in it.
// The two cases that go through the render command are left out of the suite: they hold the
// command to the rule, no break below is theirs to catch, and each starts a browser twice.
const r = String.raw;
const SHOWN = r`const shown = (el) => el.checkVisibility({ visibilityProperty: true });`;
const IN_FRAME = r`return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };`;
const ELSEWHERE = r`const elsewhere = (url) => /^https?:/.test(url) && new URL(url).origin !== location.origin;`;
const LAZY = r`const lazyAway = (img) => img.loading === 'lazy' && !img.complete && !inFrame(img);`;
const AWAY_IMG = 'if (elsewhere(url)) { defer(img, `a picture from another origin did not load (${url})`); continue; }';
const AWAY = r`if (elsewhere(url)) { away++; return; }`;
const SVG = r`if (el instanceof SVGImageElement && shown(el) && el.href.baseVal) ask(el, 'svg image', el.href.baseVal);`;
const BACKGROUND = r`if (!image.includes('url(') || image.includes('image-set(') || !visible(el)) continue;`;
const LAYERS = r`for (const m of image.matchAll(/url\("([^"\\]+)"\)/g)) ask(el, 'background', m[1]);`;
const PLACES = r`if (answers[i] === 'missing') miss(places[0].el, places[0].via, label(url), places.length);`;

export default {
  target: 'scripts/layout-audit-core.mjs',
  copy: ['scripts', 'fixtures/layout', 'fixtures/operable', 'fixtures/golden', 'package.json'],
  test: ['node', '--test', '--test-skip-pattern', 'through render', 'fixtures/layout/pictures.test.mjs'],
  mutations: [
    // ---- an <img>
    { name: 'pictures: an <img> that did not load passes', find: r`if (img.naturalWidth > 0) { checked.pictures++; continue; }`, replace: r`if (true) { checked.pictures++; continue; }` },
    { name: 'pictures: the fallback read in place of the chosen source', find: r`      const url = img.currentSrc;`, replace: r`      const url = img.src;` },
    { name: 'pictures: an <img> with no address is a picture that failed', find: "      if (!url) continue;   // no address at all: nothing was asked for, so nothing failed\n", replace: '' },
    { name: 'pictures: a missing <img> not counted as judged', find: "      checked.pictures++;\n      miss(img, 'img',", replace: "      miss(img, 'img'," },
    { name: 'pictures: an <img> nobody sees judged', find: r`all.filter((el) => el.tagName === 'IMG' && shown(el));`, replace: r`all.filter((el) => el.tagName === 'IMG');` },
    { name: 'pictures: visibility:hidden no longer keeps a picture out', find: SHOWN, replace: r`const shown = (el) => el.checkVisibility();` },
    { name: 'pictures: a picture at opacity 0 is kept out', find: SHOWN, replace: r`const shown = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true });` },
    // ---- the wait
    { name: 'pictures: judged before they settled', find: r`const pending = imgs.filter((img) => !img.complete && !lazyAway(img));`, replace: r`const pending = [];` },
    { name: 'pictures: the wait ends at the first picture to answer', find: r`Promise.all(pending.map((img) => new Promise((done) => {`, replace: r`Promise.race(pending.map((img) => new Promise((done) => {` },
    { name: 'pictures: the wait for an <img> has no end', find: "      new Promise((done) => setTimeout(done, WAIT)),\n", replace: '' },
    { name: 'pictures: one still loading after the wait passes in silence', find: 'if (!img.complete) { defer(img, `a picture was still loading after ${WAIT / 1000} s`); continue; }', replace: 'if (!img.complete) continue;' },
    // ---- lazy
    { name: 'pictures: a lazy one below the fold waited for', find: LAZY, replace: r`const lazyAway = () => false;` },
    { name: 'pictures: lazy excuses one that was asked for and failed', find: LAZY, replace: r`const lazyAway = (img) => img.loading === 'lazy' && !inFrame(img);` },
    { name: 'pictures: lazy excuses one in the frame', find: LAZY, replace: r`const lazyAway = (img) => img.loading === 'lazy' && !img.complete;` },
    { name: 'pictures: a lazy one above the frame taken as in it', find: IN_FRAME, replace: IN_FRAME.replace('r.bottom > 0 && ', '') },
    { name: 'pictures: a lazy one left of the frame taken as in it', find: IN_FRAME, replace: IN_FRAME.replace('r.right > 0 && ', '') },
    { name: 'pictures: a lazy one below the frame taken as in it', find: IN_FRAME, replace: IN_FRAME.replace('r.top < innerHeight && ', '') },
    { name: 'pictures: a lazy one right of the frame taken as in it', find: IN_FRAME, replace: IN_FRAME.replace(' && r.left < innerWidth', '') },
    { name: 'pictures: lazy ones not counted in the report', find: r`if (lazy) manual.push(`, replace: r`if (false) manual.push(` },
    { name: 'pictures: the note on lazy pictures printed for every page', find: r`if (lazy) manual.push(`, replace: r`if (true) manual.push(` },
    // ---- another origin, and the page's own
    { name: 'pictures: the page\'s own origin taken for another', find: ELSEWHERE, replace: r`const elsewhere = (url) => /^https?:/.test(url);` },
    { name: 'pictures: another origin taken for the page\'s own', find: ELSEWHERE, replace: r`const elsewhere = () => false;` },
    { name: 'pictures: another origin\'s failure a finding against the screen', find: `      ${AWAY_IMG}\n`, replace: '' },
    { name: 'pictures: another origin\'s failure passed in silence', find: AWAY_IMG, replace: r`if (elsewhere(url)) continue;` },
    { name: 'pictures: another origin\'s failure counted as judged', find: AWAY_IMG, replace: AWAY_IMG.replace('{ defer(', '{ checked.pictures++; defer(') },
    { name: 'pictures: another origin asked a second time', find: AWAY, replace: r`if (elsewhere(url)) away++;` },
    { name: 'pictures: what could not be asked about not counted', find: AWAY, replace: r`if (elsewhere(url)) return;` },
    { name: 'pictures: the note on another origin dropped', find: r`if (away) manual.push(`, replace: r`if (false) manual.push(` },
    { name: 'pictures: the note on another origin printed for every page', find: r`if (away) manual.push(`, replace: r`if (true) manual.push(` },
    { name: 'pictures: a blob: background asked for again', find: "      if (url.startsWith('blob:')) return;   // may be let go once drawn: asking again would lie\n", replace: '' },
    // ---- an SVG <image>
    { name: 'pictures: an SVG <image> not read', find: SVG, replace: r`if (el instanceof SVGImageElement && shown(el) && el.href.baseVal) continue;` },
    { name: 'pictures: a hidden SVG <image> judged', find: SVG, replace: SVG.replace(' && shown(el)', '') },
    { name: 'pictures: an SVG <image> with no address asked for', find: SVG, replace: SVG.replace(' && el.href.baseVal', '') },
    // ---- a background
    { name: 'pictures: backgrounds not read', find: LAYERS, replace: LAYERS.replace('image.matchAll(', "''.matchAll(") },
    { name: 'pictures: only the first layer of a background read', find: LAYERS, replace: r`for (const m of [image.match(/url\("([^"\\]+)"\)/)].filter(Boolean)) ask(el, 'background', m[1]);` },
    { name: 'pictures: a background that holds an image-set() read', find: BACKGROUND, replace: BACKGROUND.replace(r` || image.includes('image-set(')`, '') },
    { name: 'pictures: a background with no box to paint in judged', find: BACKGROUND, replace: BACKGROUND.replace(' || !visible(el)', '') },
    { name: 'pictures: the page\'s own background not read', find: "for (const el of [root, ...all]) {\n      if (ignored(el)) continue;", replace: "for (const el of all) {\n      if (ignored(el)) continue;" },
    { name: 'pictures: data-layout-ignore on the body does not keep its background out', find: "      if (ignored(el)) continue;\n      const image = getComputedStyle(el).backgroundImage;", replace: "      const image = getComputedStyle(el).backgroundImage;" },
    // ---- asking again
    { name: 'pictures: an SVG address judged as the page spelled it, not as the browser resolved it', find: r`try { url = new URL(written, document.baseURI).href; } catch { return; }`, replace: r`url = written;` },
    { name: 'pictures: an SVG address no browser could ask for stops the audit', find: r`try { url = new URL(written, document.baseURI).href; } catch { return; }`, replace: r`url = new URL(written, document.baseURI).href;` },
    { name: 'pictures: an address that failed answers loaded', find: r`probe.onerror = () => done('missing');`, replace: r`probe.onerror = () => done('loaded');` },
    { name: 'pictures: an address that loaded answers missing', find: r`probe.onload = () => done('loaded');`, replace: r`probe.onload = () => done('missing');` },
    { name: 'pictures: asking again has no time limit', find: "      setTimeout(() => done('pending'), WAIT);\n", replace: '' },
    { name: 'pictures: a background still loading after the wait passes in silence', find: 'if (answers[i] === \'pending\') { defer(places[0].el, `a picture was still loading after ${WAIT / 1000} s`); return; }', replace: r`if (answers[i] === 'pending') return;` },
    { name: 'pictures: asked-for places not counted', find: "      checked.pictures += places.length;\n", replace: '' },
    { name: 'pictures: a background\'s second place not counted in its finding', find: PLACES, replace: PLACES.replace(', places.length);', ');') },
    // ---- the finding
    { name: 'pictures: one finding for every place, not for every address', find: r`const m = missing.get(url) ?? { el, via, url, count: 0 };`, replace: r`const m = { el, via, url, count: 0 }; url += ' '.repeat(missing.size);` },
    { name: 'pictures: the address reported in full, not as the way there from the page', find: r`return same < 3 ? url : `, replace: r`return true ? url : ` },
    { name: 'pictures: an address of another scheme rewritten as a way from the page', find: r`return same < 3 ? url : `, replace: r`return ` },
    { name: 'pictures: a data: address printed whole', find: 'if (url.startsWith(\'data:\')) return `${url.slice(0, 40)}… (${url.length} characters)`;', replace: r`if (url.startsWith('data:')) return url;` },
    { name: 'pictures: one place written as "1 places"', find: "const places = `(${m.count} place${m.count === 1 ? '' : 's'})`;", replace: 'const places = `(${m.count} places)`;' },
    { name: 'pictures: lowered to WARN', find: r`add('picture-missing', 'ERROR', m.el,`, replace: r`add('picture-missing', 'WARN', m.el,` },
    { name: 'pictures: no longer counted in what was measured', find: r`interactive: 0, paints: 0, pictures: 0 };`, replace: r`interactive: 0, paints: 0 };` },
    { name: 'pictures: the report no longer says what a picture is judged on', find: r`manual.push('A picture is judged only on having loaded`, replace: r`manual.push('Pictures: judged on having loaded` },
  ],
};
