// Planted breaks for the operability audit's reading of links that lead nowhere.
//   node scripts/mutation-run.mjs fixtures/operable/links.mutations.mjs
// The suite named below must fail for every one. A break that no longer applies fails the run.
// One branch has no break here: the look-up of each name in its folder's own listing changes the
// answer only on a disk that folds capitals, so a break of it survives on a disk that does not.
const r = String.raw;
const ADDRESS = r`if (el.protocol === 'file:' && DOCUMENT_FILE.test(raw.split(/[?#]/)[0])) suspect('file', { url: el.href });`;
const DOCUMENT_FILE = r`const DOCUMENT_FILE = /^[\w.~-][\w.~/-]*\.(?:html?|pdf)$/i;`;
const NOTHING = r`const RUNS_NOTHING = ['', 'void0', 'void(0)'];`;
const ROUTE = r`if (!id || /[/!?=]/.test(id)) return;`;
const LOOKUP = r`const target = document.getElementById(id) ?? document.getElementById(decoded)`;
const ABOVE = r`return pageListens.click || typeof document.onclick === 'function' || typeof window.onclick === 'function' ? 'the document' : null;`;
const PROBE = r`else if ((type === 'click' ? this === document || this === window : (type === 'hashchange' || type === 'popstate') && this === window) && byPage()) page[type === 'click' ? 'click' : 'routes'] = true;`;
const ROUTES = r`routes: pageListens.routes || typeof window.onhashchange === 'function' || typeof window.onpopstate === 'function' };`;
const IS_LINK = r`if (el.matches('a[href]') && el instanceof HTMLElement && (role === null || role === 'link') && el.getAttribute('aria-disabled') !== 'true' && rendered(el)) readLink(el);`;
const FILE_STATE = r`if (link.kind === 'file' && link.missing !== true) { if (link.missing === undefined) unread++; continue; }`;
const ROUTED = r`if (facts.routes && (link.kind === 'fragment' || link.href === '#')) { routed.push(link); continue; }`;
const UNDER = r`if (link.above) { under.push(link); continue; }`;

export default {
  target: 'scripts/operability-core.mjs',
  copy: ['scripts', 'fixtures/operable', 'fixtures/layout', 'fixtures/golden', 'runtime/ui-sdk'],
  test: ['node', '--test', 'fixtures/operable/links.test.mjs'],
  mutations: [
    // ---- what a placeholder is
    { name: 'links: a file address that names another machine stops the audit', find: r`try { file = path.normalize(fileURLToPath(link.url)); } catch { continue; }`, replace: r`file = path.normalize(fileURLToPath(link.url));` },
    { name: 'links: a doubled slash in a file address is looked up as an empty name', find: r`try { file = path.normalize(fileURLToPath(link.url)); } catch { continue; }`, replace: r`try { file = fileURLToPath(link.url); } catch { continue; }` },
    { name: 'judge: links under a listener not counted as not judged', find: r`linksNotJudged: { listener: under.length,`, replace: r`linksNotJudged: { listener: 0,` },
    { name: 'judge: links read for a router not counted as not judged', find: r`router: routed.length, file: unread }`, replace: r`router: 0, file: unread }` },
    { name: 'judge: file links not read not counted as not judged', find: r`router: routed.length, file: unread }`, replace: r`router: routed.length, file: 0 }` },
    { name: 'links: href="#" not read', find: r`if (raw === '' || raw === '#') { suspect('placeholder'); return; }`, replace: r`if (raw === '') { suspect('placeholder'); return; }` },
    { name: 'links: an empty href not read', find: r`if (raw === '' || raw === '#') { suspect('placeholder'); return; }`, replace: r`if (raw === '#') { suspect('placeholder'); return; }` },
    { name: 'links: an href of spaces not trimmed', find: r`const raw = el.getAttribute('href').trim();`, replace: r`const raw = el.getAttribute('href');` },
    { name: 'links: a javascript: href that runs nothing not read', find: r`if (RUNS_NOTHING.includes(raw.slice('javascript:'.length).replace(/[;\s]/g, ''))) suspect('placeholder');`, replace: '' },
    { name: 'links: every javascript: href is a dead end', find: r`if (RUNS_NOTHING.includes(raw.slice('javascript:'.length).replace(/[;\s]/g, ''))) suspect('placeholder');`, replace: r`suspect('placeholder');` },
    { name: 'links: a bare javascript: runs something', find: NOTHING, replace: r`const RUNS_NOTHING = ['void0', 'void(0)'];` },
    { name: 'links: void 0 runs something', find: NOTHING, replace: r`const RUNS_NOTHING = ['', 'void(0)'];` },
    { name: 'links: void(0) runs something', find: NOTHING, replace: r`const RUNS_NOTHING = ['', 'void0'];` },
    { name: 'links: a space or a semicolon in a javascript: href makes it run something', find: r`.replace(/[;\s]/g, ''))) suspect('placeholder');`, replace: r`)) suspect('placeholder');` },
    { name: 'links: the javascript: scheme matched on the text as written', find: r`if (el.protocol === 'javascript:') {`, replace: r`if (raw.startsWith('javascript:')) {` },
    // ---- which file is read
    { name: 'links: this page under another query read as this page', find: r`if (el.href.split('#')[0] !== here) {`, replace: r`if (el.href.split(/[?#]/)[0] !== here.split('?')[0]) {` },
    { name: 'links: any address on the disk is read as a file, whatever its shape', find: ADDRESS, replace: r`if (el.protocol === 'file:') suspect('file', { url: el.href });` },
    { name: 'links: a relative address that resolved off the disk read as a file', find: ADDRESS, replace: r`if (DOCUMENT_FILE.test(raw.split(/[?#]/)[0])) suspect('file', { url: el.href });` },
    { name: 'links: a query or a fragment after the name keeps a file from being read', find: ADDRESS, replace: ADDRESS.replace('raw.split(/[?#]/)[0]', 'raw') },
    { name: 'links: a path from the root or from another host read as a file', find: DOCUMENT_FILE, replace: r`const DOCUMENT_FILE = /^[\w.~/-]*\.(?:html?|pdf)$/i;` },
    { name: 'links: a name with a percent-escape read as a file', find: DOCUMENT_FILE, replace: r`const DOCUMENT_FILE = /^[\w.~%-][\w.~%/-]*\.(?:html?|pdf)$/i;` },
    { name: 'links: any extension read as a file', find: DOCUMENT_FILE, replace: r`const DOCUMENT_FILE = /^[\w.~-][\w.~/-]*\.\w+$/i;` },
    { name: 'links: an extension in capitals not read', find: DOCUMENT_FILE, replace: r`const DOCUMENT_FILE = /^[\w.~-][\w.~/-]*\.(?:html?|pdf)$/;` },
    { name: 'links: .htm not read', find: DOCUMENT_FILE, replace: r`const DOCUMENT_FILE = /^[\w.~-][\w.~/-]*\.(?:html|pdf)$/i;` },
    { name: 'links: .pdf not read', find: DOCUMENT_FILE, replace: r`const DOCUMENT_FILE = /^[\w.~-][\w.~/-]*\.(?:html?)$/i;` },
    { name: 'links: with no lock folder a file is read all the same', find: r`if (link.kind !== 'file' || root === null) continue;`, replace: r`if (link.kind !== 'file') continue;` },
    { name: 'links: a lock folder named from where the command runs is not found', find: r`inFolder(path.resolve(root), file);`, replace: r`inFolder(root, file);` },
    { name: 'links: a file outside the lock folder is read', find: "  if (!file.startsWith(root + path.sep)) return null;\n", replace: '' },
    { name: 'links: a folder whose name starts like the lock folder counts as inside it', find: r`if (!file.startsWith(root + path.sep)) return null;`, replace: r`if (!file.startsWith(root)) return null;` },
    { name: 'links: a file that is not there walks its folders all the same', find: "  if (!existsSync(file)) return false;\n", replace: '' },
    { name: 'links: a file outside the lock folder is missing', find: r`if (found !== null) link.missing = !found;`, replace: r`link.missing = !found;` },
    // ---- what a fragment is
    { name: 'links: a fragment shaped like a route read as an id', find: ROUTE, replace: r`if (!id) return;` },
    { name: 'links: a fragment with a slash read as an id', find: ROUTE, replace: r`if (!id || /[!?=]/.test(id)) return;` },
    { name: 'links: a fragment with ! read as an id', find: ROUTE, replace: r`if (!id || /[/?=]/.test(id)) return;` },
    { name: 'links: a fragment with ? read as an id', find: ROUTE, replace: r`if (!id || /[/!=]/.test(id)) return;` },
    { name: 'links: a fragment with = read as an id', find: ROUTE, replace: r`if (!id || /[/!?]/.test(id)) return;` },
    { name: 'links: a link to this page itself read as a fragment', find: ROUTE, replace: r`if (/[/!?=]/.test(id)) return;` },
    { name: 'links: the fragment taken from the text as written', find: r`const id = el.hash.slice(1);`, replace: r`const id = raw.slice(1);` },
    { name: 'links: an id is not looked up as written', find: LOOKUP, replace: r`const target = document.getElementById(decoded)` },
    { name: 'links: an id is not looked up decoded', find: LOOKUP, replace: r`const target = document.getElementById(id)` },
    { name: 'links: a fragment that is no escape stops the audit', find: r`try { decoded = decodeURIComponent(id); } catch { /* judged as written */ }`, replace: r`decoded = decodeURIComponent(id);` },
    { name: 'links: any element with a name is a place', find: r`?? [...document.getElementsByName(decoded)].find((named) => named.tagName === 'A');`, replace: r`?? [...document.getElementsByName(decoded)][0];` },
    { name: 'links: <a name> is not a place', find: "\n      ?? [...document.getElementsByName(decoded)].find((named) => named.tagName === 'A');", replace: ';' },
    { name: 'links: #top is a missing place', find: r`if (!target && decoded.toLowerCase() !== 'top') suspect('fragment', { id });`, replace: r`if (!target) suspect('fragment', { id });` },
    { name: 'links: #TOP is a missing place', find: r`decoded.toLowerCase() !== 'top'`, replace: r`decoded !== 'top'` },
    // ---- who answers a click
    { name: 'links: a link\'s own listener not seen', find: r`handled: listens(el), above: listenerAbove(el)`, replace: r`handled: false, above: listenerAbove(el)` },
    { name: 'links: a listener above taken as the link\'s own', find: r`handled: listens(el), above: listenerAbove(el)`, replace: r`handled: listens(el) || !!listenerAbove(el), above: listenerAbove(el)` },
    { name: 'links: an inline onclick not seen', find: r`const listens = (el) => clicked.has(el) || typeof el.onclick === 'function';`, replace: r`const listens = (el) => clicked.has(el);` },
    { name: 'links: a listener added by script not seen', find: r`const listens = (el) => clicked.has(el) || typeof el.onclick === 'function';`, replace: r`const listens = (el) => typeof el.onclick === 'function';` },
    { name: 'links: a listener on the direct parent not seen', find: r`for (let a = el.parentElement; a; a = a.parentElement) if (listens(a))`, replace: r`for (let a = el.parentElement?.parentElement; a; a = a.parentElement) if (listens(a))` },
    { name: 'links: the listener above named with the words inside it', find: r`return describe(a).split(' "')[0];`, replace: r`return describe(a);` },
    { name: 'links: a click listener on the document not seen', find: PROBE, replace: PROBE.replace('this === document || this === window :', 'this === window :') },
    { name: 'links: a click listener on the window not seen', find: PROBE, replace: PROBE.replace('this === document || this === window :', 'this === document :') },
    { name: 'links: what the probe saw on the document or the window not read', find: ABOVE, replace: ABOVE.replace('pageListens.click || ', '') },
    { name: 'links: document.onclick not read', find: ABOVE, replace: ABOVE.replace(r`typeof document.onclick === 'function' || `, '') },
    { name: 'links: window.onclick not read', find: ABOVE, replace: ABOVE.replace(r` || typeof window.onclick === 'function'`, '') },
    { name: 'links: the driver\'s own listener taken as the page\'s', find: PROBE, replace: PROBE.replace(' && byPage()) page[', ') page[') },
    { name: 'links: an anonymous frame counts as a source of the page', find: r`!['', '<anonymous>'].includes(`, replace: r`![''].includes(` },
    { name: 'links: with no stack to read the listener is the driver\'s', find: r`return frames.length === 0 || frames.some(`, replace: r`return frames.some(` },
    // ---- a router
    { name: 'links: a hashchange listener is no router', find: PROBE, replace: PROBE.replace(r`(type === 'hashchange' || type === 'popstate')`, r`type === 'popstate'`) },
    { name: 'links: a popstate listener is no router', find: PROBE, replace: PROBE.replace(r`(type === 'hashchange' || type === 'popstate')`, r`type === 'hashchange'`) },
    { name: 'links: a router\'s listener counts wherever it was put', find: PROBE, replace: PROBE.replace(r`(type === 'hashchange' || type === 'popstate') && this === window)`, r`(type === 'hashchange' || type === 'popstate'))`) },
    { name: 'links: what the probe saw of a router not read', find: ROUTES, replace: ROUTES.replace('pageListens.routes || ', '') },
    { name: 'links: window.onhashchange not read', find: ROUTES, replace: ROUTES.replace(r`typeof window.onhashchange === 'function' || `, '') },
    { name: 'links: window.onpopstate not read', find: ROUTES, replace: ROUTES.replace(r` || typeof window.onpopstate === 'function'`, '') },
    // ---- which element is a link to judge
    { name: 'links: a link that says it is a button is read', find: IS_LINK, replace: IS_LINK.replace(r`(role === null || role === 'link') && `, '') },
    { name: 'links: a link that says it is a link is not read', find: IS_LINK, replace: IS_LINK.replace(r`(role === null || role === 'link')`, 'role === null') },
    { name: 'links: a link switched off is read', find: IS_LINK, replace: IS_LINK.replace(r` && el.getAttribute('aria-disabled') !== 'true'`, '') },
    { name: 'links: aria-disabled="false" taken as switched off', find: IS_LINK, replace: IS_LINK.replace(r`el.getAttribute('aria-disabled') !== 'true'`, r`!el.hasAttribute('aria-disabled')`) },
    { name: 'links: a link that is not rendered is read', find: IS_LINK, replace: IS_LINK.replace(' && rendered(el)', '') },
    { name: 'links: a link drawn in an SVG is read as an HTML link', find: IS_LINK, replace: IS_LINK.replace(' && el instanceof HTMLElement', '') },
    { name: 'links: a link read is not counted', find: "    linkCount++;\n", replace: '' },
    { name: 'links: a fragment is not counted as a reference', find: "    referenceCount++;\n    let decoded = id;", replace: '    let decoded = id;' },
    { name: 'links: the count of links dropped from the report', find: r`links: facts.linkCount ?? 0,`, replace: r`links: 0,` },
    // ---- the judge
    { name: 'judge: a link with its own listener is judged', find: "    if (link.handled) continue;\n", replace: '' },
    { name: 'judge: a router excuses nothing', find: `    ${ROUTED}\n`, replace: '' },
    { name: 'judge: "#" under a router still a finding', find: ROUTED, replace: ROUTED.replace(r`(link.kind === 'fragment' || link.href === '#')`, r`link.kind === 'fragment'`) },
    { name: 'judge: a fragment under a router still a finding', find: ROUTED, replace: ROUTED.replace(r`(link.kind === 'fragment' || link.href === '#')`, r`link.href === '#'`) },
    { name: 'judge: a router excuses an empty href and a javascript: href too', find: ROUTED, replace: ROUTED.replace(r`(link.kind === 'fragment' || link.href === '#')`, r`link.kind !== 'file'`) },
    { name: 'judge: a link under a listener is a finding', find: `    ${UNDER}\n`, replace: '' },
    { name: 'judge: a missing file under a listener is a finding', find: UNDER, replace: r`if (link.above && link.kind !== 'file') { under.push(link); continue; }` },
    { name: 'judge: a link under a listener stops the run again (exit 6)', find: UNDER, replace: r`if (link.above) { under.push(link); deferred.push(link.desc); continue; }` },
    { name: 'judge: a file that is there is a finding', find: FILE_STATE, replace: FILE_STATE.replace('link.missing !== true', 'link.missing === undefined') },
    { name: 'judge: a file that was not read is a finding', find: FILE_STATE, replace: FILE_STATE.replace('link.missing !== true', 'link.missing === false') },
    { name: 'judge: a file that was not read is not counted', find: FILE_STATE, replace: FILE_STATE.replace('if (link.missing === undefined) unread++; ', '') },
    { name: 'judge: a file that was read and is there is counted as not read', find: FILE_STATE, replace: FILE_STATE.replace('if (link.missing === undefined) unread++;', 'unread++;') },
    { name: 'judge: a missing place reported under the wrong rule', find: "if (link.kind === 'fragment') {\n      add('broken-reference'", replace: "if (false) {\n      add('broken-reference'" },
    { name: 'judge: a dead link is a warning', find: r`add('dead-link', 'ERROR', link.desc,`, replace: r`add('dead-link', 'WARN', link.desc,` },
    { name: 'judge: a link to a missing place is a warning', find: r`add('broken-reference', 'ERROR', link.desc,`, replace: r`add('broken-reference', 'WARN', link.desc,` },
    { name: 'judge: the note on routes printed for every page', find: '...(routed.length ? [', replace: '...(true ? [' },
    { name: 'judge: the note on links under a listener printed for every page', find: '...(under.length ? [', replace: '...(true ? [' },
    { name: 'judge: the note on files not read printed for every page', find: '...(unread ? [', replace: '...(true ? [' },
    { name: 'judge: the report no longer says how far a link is followed', find: 'a link over http(s), a path from the root', replace: 'a path from the root' },
  ],
};
