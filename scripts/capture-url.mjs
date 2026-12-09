#!/usr/bin/env node
/**
 * capture-url.mjs — rung 3 of the capture ladder (references/spec-capture.md): the design tokens a
 * LIVE PAGE declares, read from the stylesheets that page loaded, and carried only where the
 * page's own root computes the same value.
 *
 *   --url <address>  ──▶  capture.json { variableDefs, codeCapture, urlCapture }  ──▶  capture-figma.mjs --input … --out <lock>
 *
 * WHAT IT DOES, in order
 *   1. Opens the ONE address named by --url in the pinned Chromium, started by the launch helper
 *      (scripts/launch-core.mjs, CONTRACT.md §Browser launch): a page that is not on this machine
 *      gets the sandbox or is not opened (--accept-no-sandbox is the one way past, and the
 *      bundle then says so). A fresh profile: no cookie, no storage, no service
 *      worker, no download, no permission.
 *   2. Keeps every stylesheet the page's main frame loaded (the body of each stylesheet response)
 *      and the text of every <style> element, once they have stopped changing. A page that moves
 *      to another page of its host starts that list again: what is read is the page that is
 *      there at the end. (A document a script writes in place of its own, document.write, is not
 *      a move the browser tells of: the sheets of the page as loaded stay listed, and the live
 *      check decides as ever.)
 *   3. Hands those texts, as files, to capture-code.mjs: the same reader, the same rules, the same
 *      lists of what was not carried and why (`codeCapture`). Nothing is read twice by two rules.
 *   4. THE RULE OF THIS READER: a value is carried only when the live page agrees. For every key
 *      capture-code carried, the root element's computed value of that custom property is read
 *      (a dark colour with the page told to prefer dark) and compared as text. A value the root
 *      does not compute as declared is not carried and is listed with both values
 *      (`urlCapture.live.disagreed`): another sheet won, a script set it, or its scope (.dark,
 *      [data-theme]) is one this page's root does not carry. A typography role the check leaves
 *      incomplete is dropped whole.
 *      --carry-live is the one way past that rule, and it says so: where the text and the page
 *      differ, the value the page computes is taken, when the text itself declares that value
 *      for that name at the bare root under one @supports condition the page's browser meets (a
 *      fallback first, a newer notation after), and it is a value of the key's kind (the same
 *      reader decides: capture-code reads the values as a sheet of their own). Never a value
 *      declared under a class or an attribute (a theme), under @media or any other rule, or
 *      nowhere at the root, never one the text also declares for the name somewhere else, and
 *      never a dark key: no theme is filled with another. Each is listed in
 *      `urlCapture.live.fromPage` and counted on the terminal. One limit is left, and CONTRACT.md
 *      spells it out: the order of two root rules is not checked, so read `fromPage` before a
 *      value is trusted on a page that shows a theme.
 *
 * A PAGE IS NOT TRUSTED TO HELP. What this script asks of the page it asks in a script world of
 * its own, where the page's scripts do not run: a getComputedStyle the page replaced does not
 * answer. The clock is held here: a run that has not finished 5 s after --timeout is ended,
 * exit 5. A dialog is dismissed. Text from the page or the browser is printed as one line, with
 * no control character, cut at 300. The exit is never 1.
 *
 * THE GUARD. The page stays on the host it was named by.
 *   - A navigation of the page's main frame to another host is refused before it is sent: the
 *     browser holds every document request, each hop of a redirect included, until it is judged
 *     here. One that names another host ends the run, exit 5, nothing written, and that host is
 *     never asked. So does a script that sends the page elsewhere. A redirect on the same host
 *     is followed. A window the page opens is held to the launch rule (§Browser launch), and a
 *     main-frame request for another host seen there ends the run as it is asked for.
 *   - What a page takes from elsewhere (a stylesheet, a font, a picture, a frame inside it) is
 *     not refused: a page is not itself without it. Every host that was asked is on the record
 *     (`urlCapture.hosts`).
 *   - The address is written down as origin and path. A query and a fragment are asked for as
 *     given and this script never writes them, to the bundle or the terminal; an address with a
 *     name and a password in it is refused, and no argument's value is printed back. (Text the
 *     page itself puts in a value or a stylesheet is the page's, and is written as read.)
 *
 * WHAT IT DOES NOT DO, and so does not claim
 *   - It reads declared custom properties. A site that declares none (values written straight
 *     into rules, or class names from a build) gives exit 6: reading its painted colours and type
 *     off the screen is still a person's or a model's work, at the same rung.
 *   - It does not read a sheet built in script (a constructed stylesheet, rules inserted one at a
 *     time): no text of it arrives. Its tokens are absent, never wrong: nothing unchecked is carried.
 *   - It looks at the root element only, at one size (1280 x 800), signed out, as the page is
 *     when it has loaded. A scope held by another element is not looked at.
 *   - It does not judge frames, workers or sockets the page opens.
 *
 * DETERMINISTIC: the same bytes served give the same bundle, for a page whose scripts do the same
 * thing each time and whose values hold still. A page that changes close to the end of the
 * timeout, or moves just as it is read, may be 0 on one run and 6 on the next; never a wrong value. No timestamp; the sheets are numbered in an order that does not depend on
 * which arrived first.
 *
 * Exit codes (CONTRACT.md): 0 = at least one value was carried, each agreed by the live page or,
 * under --carry-live, taken from it and marked · 2 = usage, an --out that cannot be written or
 * that something was put at during the run, the browser package missing, capture-code failing,
 * or an error this script did not expect, as one line · 5 = the browser did not start, the page
 * did not load or answered with an error status, it left its host, the browser could not be
 * asked, or the run did not finish by the clock · 6 = inconclusive: the stylesheets did not stop
 * changing within --timeout, the page moved after they were read, no declared token was read, or
 * no value was carried. On 6 the bundle is written without variableDefs, so capture-figma
 * refuses it. On 5 nothing is written. A bundle already at --out is removed before the page is
 * opened, so an older capture is never left where this one was expected, and the new one is
 * written once, to a name nothing is at.
 */

import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { closeSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACCEPT_NO_SANDBOX, launchBrowser, watchLanding, within } from './launch-core.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const CAPTURE_CODE = path.join(SCRIPT_DIR, 'capture-code.mjs');
// The build render.mjs pins (channel "chromium" = Playwright's full Chromium, not the headless shell).
const CHROMIUM_CHANNEL = 'chromium';
const VIEWPORT = { width: 1280, height: 800 };
const DEFAULT_TIMEOUT = 30000;
const MAX_TIMEOUT = 600000;
const QUIET_LOOKS = 3;      // looks in a row that must be the same before the sheets are read
const LOOK_EVERY = 250;     // ms between two looks
const MAX_LIVE = 1000;      // characters of a live value written down
const GRACE = 5000;         // ms past --timeout at which a run that has not finished is ended
const CARRY_LIVE = '--carry-live';
const ROLE_NEEDS = ['family', 'size', 'weight', 'line-height'];

const HELP = `capture-url.mjs — the design tokens a live page declares, each checked against what its root computes

  node scripts/capture-url.mjs --url <http(s) address> --out <capture.json> [--timeout <ms>] [${CARRY_LIVE}] [${ACCEPT_NO_SANDBOX}]
  node scripts/capture-figma.mjs --input <capture.json> --out <design-lock.json> [--merge]

  --url <address>      the one page to open. The run stays on its host: a redirect or a script that
                       sends the page to another host ends it (exit 5). Name that address instead.
  --out <path>         the bundle to write. A file already there is removed first.
  --timeout <ms>       for the load and for the stylesheets to stop changing (default ${DEFAULT_TIMEOUT}, at most ${MAX_TIMEOUT});
                       a run that has not finished ${GRACE} ms after it is ended (exit 5)
  ${CARRY_LIVE}         where the text and the page differ, take the value the page computes, if it is a
                       value of that key's kind. Each one is listed in urlCapture.live.fromPage and
                       counted on the terminal: it is the page's word alone, not the stylesheet's
  ${ACCEPT_NO_SANDBOX}  open a page that is not on this machine even if the browser's sandbox does not
                       start here; the bundle says so

  exit 0 = values carried, each agreed by the live page · 2 = usage or setup · 5 = the page did not
  load, or left its host · 6 = inconclusive (no declared token, none agreed, or the page did not settle)`;

function fail(msg) {
  console.error(`capture-url: ${msg} (exit 2 = setup/usage error)`);
  process.exit(2);
}

function parseArgs(argv) {
  const args = { url: null, out: null, timeout: DEFAULT_TIMEOUT, acceptNoSandbox: false, carryLive: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--url') args.url = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === ACCEPT_NO_SANDBOX) args.acceptNoSandbox = true;
    else if (a === CARRY_LIVE) args.carryLive = true;
    else if (a === '--timeout') {
      const v = argv[++i];
      if (!/^\d+$/.test(v ?? '') || Number(v) < 1 || Number(v) > MAX_TIMEOUT) fail(`--timeout needs a whole number of milliseconds from 1 to ${MAX_TIMEOUT}`);
      args.timeout = Number(v);
    } else {
      // Only the name of a flag is printed, never what follows it or a bare word: either may be an address with a secret in it.
      const flag = /^--[a-z][a-z-]{0,30}/.exec(String(a))?.[0];
      fail(flag ? `unknown argument ${flag}; see --help (a value is given after a space, not after =)` : 'an argument that is not a flag was given (its text is not printed); see --help');
    }
  }
  return args;
}

// The address, or the reason it is not one this script opens. Nothing of a refused address is
// printed: what cannot be read as one may be a secret from end to end.
function addressOf(given) {
  let url;
  try { url = new URL(given); } catch { fail('--url needs an http(s) address, written in full (https://example.com/page)'); }
  if (url.protocol === 'file:') fail('--url is for a page a server answers with; for files on this machine use capture-code.mjs --root <folder>');
  if (url.protocol !== 'http:' && url.protocol !== 'https:') fail('--url needs an http(s) address');
  if (url.username || url.password) fail('--url holds a name and a password: an address is written into the bundle, so one that carries a secret is not opened');
  return url;
}
const parsed = (u) => { try { return new URL(u); } catch { return null; } };
// Where a thing came from, in words safe to store: origin and path, never a query or a fragment.
const placeOf = (u) => { const url = parsed(u); return url && /^https?:$/.test(url.protocol) ? `${url.origin}${url.pathname}` : `${String(u).split(':')[0].slice(0, 12)}:`; };

function outTarget(out) {
  const outPath = path.resolve(out);
  let st = null;
  try { st = lstatSync(outPath); } catch (err) { if (err.code !== 'ENOENT') fail(`cannot use --out ${outPath} (${err.code ?? err.message})`); }
  if (st?.isSymbolicLink()) fail(`--out ${outPath} is a symlink: the bundle is not written through a link`);
  if (st?.isDirectory()) fail(`--out ${outPath} is a folder: name the file to write`);
  if (st && !st.isFile()) fail(`--out ${outPath} is not a regular file`);
  return { outPath, exists: Boolean(st) };
}

// Text that came from the page or the browser, made fit to print: one line, no control character, bounded.
// eslint-disable-next-line no-control-regex
const plain = (text) => String(text ?? '').split('\n')[0].replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').slice(0, 300);
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// A value with the white space CSS knows (space, tab, line feed, return, form feed) folded to one
// space outside quotes and trimmed at both ends. No other character is white space to CSS, and
// what is inside quotes is the value.
function oneSpace(v) {
  let out = ''; let quote = null; let gap = false;
  for (const c of String(v)) {
    if (quote) { out += c; if (c === quote) quote = null; continue; }
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f') { gap = out !== ''; continue; }
    if (gap) { out += ' '; gap = false; }
    if (c === '"' || c === "'") quote = c;
    out += c;
  }
  return out;
}
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

// capture-code.mjs run on a folder of sheets: its exit status and the bundle it wrote, or null.
function readSheets(work, name, files) {
  const dir = path.join(work, name);
  mkdirSync(dir);
  for (const [file, text] of files) writeFileSync(path.join(dir, file), text);
  const out = path.join(work, `${name}.json`);
  return new Promise((ok) => {
    execFile(process.execPath, [CAPTURE_CODE, '--root', dir, '--out', out], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      const status = err ? (typeof err.code === 'number' ? err.code : null) : 0;
      let bundle = null;
      try { bundle = JSON.parse(readFileSync(out, 'utf8')); } catch { /* none was written */ }
      ok({ status, stderr, bundle });
    });
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log(HELP); process.exit(0); }
  if (!args.url) fail('--url <address> is required; see --help');
  if (!args.out) fail('--out <capture.json> is required; see --help');
  const address = addressOf(args.url);
  const { outPath, exists } = outTarget(args.out);
  const home = address.host;
  const named = `${address.origin}${address.pathname}`;

  // Loaded at run time so that a machine without the package gets a setup error (exit 2), not an
  // uncaught module error: Node exits 1 on those, and 1 means a finding here.
  let chromium;
  try { ({ chromium } = await import('playwright')); } catch (err) {
    fail(`the browser package is not installed (${plain(err?.code ?? err?.message ?? err)}). Run scripts/setup-check.mjs for the install command`);
  }

  if (exists) { try { rmSync(outPath); } catch (err) { fail(`cannot replace --out ${outPath} (${err.code ?? err.message})`); } }

  const stop5 = (why) => {
    console.error(`capture-url: exit 5 (render failure/environment): ${why}. Nothing was written.`);
    process.exit(5);
  };
  // The verdict is this script's, in every case. A promise the browser package leaves unanswered
  // while a page is closing (a dialog it was dismissing, a frame that went away) is not a verdict:
  // without this, Node would end the run with exit 1, which here means a finding.
  process.on('unhandledRejection', () => {});
  // The clock is held here and not in the page: a page that never gives the browser back, or a
  // stylesheet that never ends, cannot keep the run past it.
  const deadline = Date.now() + args.timeout;
  const left = () => Math.max(1, deadline - Date.now());
  const clock = setTimeout(() => stop5(`${named} did not finish within --timeout ${args.timeout} ms and ${GRACE} ms more: the page did not give the browser back`), args.timeout + GRACE);

  let browser, policy;
  try {
    ({ browser, policy } = await launchBrowser(chromium, { target: address.href, channel: CHROMIUM_CHANNEL, acceptNoSandbox: args.acceptNoSandbox }));
  } catch (err) {
    stop5(`could not launch pinned Chromium (channel "${CHROMIUM_CHANNEL}"): ${plain(err.message)}. Run scripts/setup-check.mjs`);
  }
  if (policy.accepted) console.error(`capture-url note: sandbox off for a page that is not local, accepted by ${plain(policy.accepted)}`);
  const close = () => within(5000, browser.close().catch(() => {}));

  const context = await browser.newContext({
    viewport: VIEWPORT, deviceScaleFactor: 1, colorScheme: 'light', reducedMotion: 'reduce',
    acceptDownloads: false, serviceWorkers: 'block', permissions: [],
  });
  context.on('dialog', (dialog) => { Promise.resolve(dialog.dismiss()).catch(() => {}); });

  // --- the guard ---------------------------------------------------------------------------
  // The process ends in the step a departure is seen, and the browser is not closed first:
  // closing one whose page is in the middle of going somewhere may never finish.
  const leave = (to) => stop5(`${named} sends the page to ${plain(to)}, and a capture stays on the host it was named by. To capture that page, name that address as --url`);
  const mainNavigation = (request) => {
    if (!request.isNavigationRequest()) return false;
    try { return request.frame().parentFrame() === null; } catch { return true; }   // a window the browser has not told of yet
  };
  const elsewhere = (u) => { const url = parsed(u); return Boolean(url) && /^https?:$/.test(url.protocol) && url.host !== home ? url.host : null; };
  const hosts = new Set();
  let page = null;
  // The held page's own navigations are judged where they can be stopped before they are sent
  // (below). This hears the rest: a main-frame request of any other window in this profile.
  const ofHeldPage = (request) => { try { return request.frame().page() === page; } catch { return false; } };
  context.on('request', (request) => {
    try {
      const url = parsed(request.url());
      if (!url || !/^https?:$/.test(url.protocol)) return;
      if (mainNavigation(request) && !ofHeldPage(request) && url.host !== home) leave(url.host);
      hosts.add(url.host);
    } catch { /* not a request this can read */ }
  });
  page = await context.newPage();
  page.on('websocket', (socket) => { const url = parsed(socket.url()); if (url && /^wss?:$/.test(url.protocol)) hosts.add(url.host); });
  // Every document request of this page is held by the browser until it is judged here, each hop
  // of a redirect included (the browser's own interception; a routed request is asked about
  // once, and its redirects are followed unasked). One for the main frame that names another
  // host is failed before it is sent. Documents of frames inside the page are let through.
  // A page may move to another page of its host (a script, a refresh). Each document the main
  // frame takes starts the list of sheets again: the sheets read are the sheets of the page
  // that is there at the end, and a move after the sheets were read makes the run inconclusive.
  let documents = 0;
  let linked = [];
  let notRead = [];
  let reads = [];
  let answered = new Set();
  let pending = 0;
  let arrived = 0;
  const newDocument = () => { documents++; linked = []; notRead = []; reads = []; answered = new Set(); pending = 0; arrived = 0; };
  let cdp, mainFrameId;
  try {
    cdp = await context.newCDPSession(page);
    mainFrameId = (await cdp.send('Page.getFrameTree')).frameTree.frame.id;
    cdp.on('Fetch.requestPaused', (held) => {
      const away = held.frameId === mainFrameId ? elsewhere(held.request.url) : null;
      if (away) leave(away);
      cdp.send('Fetch.continueRequest', { requestId: held.requestId }).catch(() => {});
    });
    await cdp.send('Fetch.enable', { patterns: [{ resourceType: 'Document', requestStage: 'Request' }] });
    // A new document in the main frame, told by the browser when it is there (an answer with no
    // document, a 204 or a download, is not one; a change of address inside a document is not one).
    cdp.on('Page.frameNavigated', (event) => { if (event.frame.id === mainFrameId && !event.frame.parentId) newDocument(); });
    await cdp.send('Page.enable');
  } catch (err) {
    await close();
    stop5(`the browser could not be told to hold the page to its host (${plain(err.message)})`);
  }
  // What this script asks of the page is asked in a script world of its own: the page's scripts
  // do not run there, so a getComputedStyle or a querySelectorAll the page replaced is not the
  // one that answers, and an error text of the page's writing never comes back.
  const ask = async (expression) => {
    const { executionContextId } = await cdp.send('Page.createIsolatedWorld', { frameId: mainFrameId, worldName: 'capture-url' });
    const r = await cdp.send('Runtime.evaluate', { expression, contextId: executionContextId, returnByValue: true });
    if (r.exceptionDetails) throw new Error('the page could not be asked');
    return r.result.value;
  };
  const landing = watchLanding(page, policy, { onLeft: (why) => stop5(plain(why)) });

  // --- the stylesheets of the document the main frame holds -------------------------------------
  const REDIRECT = new Set([301, 302, 303, 307, 308]);
  const ofMain = (request) => { try { return request.resourceType() === 'stylesheet' && request.frame() === page.mainFrame(); } catch { return false; } };
  page.on('request', (request) => { if (ofMain(request)) pending++; });
  page.on('requestfinished', (request) => { if (ofMain(request) && pending > 0) pending--; });
  page.on('requestfailed', (request) => {
    if (!ofMain(request)) return;
    if (pending > 0) pending--;
    if (answered.has(request)) return;   // an error status is a failed request too, and is already listed by its status
    arrived++;
    notRead.push({ from: placeOf(request.url()), reason: 'the request failed' });
  });
  page.on('response', (response) => {
    const request = response.request();
    const status = response.status();
    if (!ofMain(request) || REDIRECT.has(status)) return;
    answered.add(request);
    arrived++;
    const from = placeOf(response.url());
    if (status < 200 || status >= 300) { notRead.push({ from, reason: `status ${status}` }); return; }
    const mine = documents; const into = linked; const lost = notRead;
    reads.push(response.text().then((text) => { if (mine === documents) into.push({ from, text }); }, () => { if (mine === documents) lost.push({ from, reason: 'the body could not be read' }); }));
  });

  let answer;
  try { answer = await page.goto(address.href, { waitUntil: 'load', timeout: left() }); } catch (err) {
    landing.left();
    await close();
    stop5(`${named} did not load: ${plain(String(err.message).split(address.href).join(named))}`);
  }
  if (!answer || answer.status() >= 400) { await close(); stop5(`${named} answered with status ${answer ? answer.status() : 'none'}`); }

  // Settled on a signal, not a stopwatch: the document, the count of sheets that arrived, the
  // sheets still on their way, and the <style> elements with the length of their text, the same
  // QUIET_LOOKS times. A look that could not be taken (the page is between two documents) is a
  // look that differs.
  const STYLES = '(() => { const s = [...document.querySelectorAll("style")]; return s.length + ":" + s.reduce((n, e) => n + e.textContent.length, 0) + ":" + document.styleSheets.length; })()';
  let settled = false;
  {
    let last = null; let same = 0;
    while (Date.now() < deadline) {
      let now = null;
      try { const before = documents; const styles = await ask(STYLES); now = `${before}|${documents}|${arrived}|${pending}|${styles}`; } catch { /* between two documents */ }
      same = now !== null && now === last && pending === 0 ? same + 1 : 0;
      last = now;
      if (same >= QUIET_LOOKS - 1) { settled = true; break; }
      await sleep(Math.min(LOOK_EVERY, left()));
    }
  }
  const readAt = documents;
  if (settled) await within(left(), Promise.all(reads));

  const landedUrl = parsed(page.url());
  const urlCapture = {
    reader: 'capture-url', rung: 3,
    address: { origin: address.origin, path: address.pathname },
    landed: landedUrl && /^https?:$/.test(landedUrl.protocol) ? { origin: landedUrl.origin, path: landedUrl.pathname } : null,
    viewport: VIEWPORT, launch: policy, settled, timeoutMs: args.timeout, carryLive: args.carryLive,
    hosts: [...hosts].sort(), sheets: [], sheetsNotRead: [...notRead].sort((a, b) => byText(a.from, b.from) || byText(a.reason, b.reason)),
    live: { checked: 0, agreed: 0, disagreed: [], fromPage: [], roleNotWhole: [] },
  };
  // Written once, to a name nothing is at: the file that was there was removed before the page
  // was opened, so whatever is there now was put there during the run and is not this script's.
  const write = (bundle) => {
    let fd;
    try {
      mkdirSync(path.dirname(outPath), { recursive: true });
      fd = openSync(outPath, 'wx');
      writeSync(fd, JSON.stringify(bundle, null, 2) + '\n');
    } catch (err) {
      if (err.code === 'EEXIST') fail(`something was put at --out ${outPath} while the page was read; it is left as it is and no bundle is written`);
      fail(`cannot write --out ${outPath} (${err.code ?? err.message})`);
    } finally { if (fd !== undefined) closeSync(fd); }
  };
  const inconclusive = async (line, extra = {}) => {
    clearTimeout(clock);   // the verdict is in; closing a browser that is still being fed a stylesheet is not waited on by the clock
    await close();
    write({ ...extra, urlCapture });
    console.error(`capture-url: ${line}`);
    console.error(`  The bundle at ${outPath} holds what was seen and no variableDefs. (exit 6 = inconclusive, not a pass)`);
    process.exit(6);
  };
  const MOVED = `${named} went to another page of its host while it was being read: what was read is of no one page.`;
  // A reading step that failed: the page moved (inconclusive), or the browser could not be asked (exit 5).
  const unread = async (err) => {
    landing.left();
    if (documents !== readAt) await inconclusive(MOVED);
    await close();
    stop5(`${named} could not be read: ${plain(err?.message)}`);
  };
  if (!settled) await inconclusive(`the stylesheets of ${named} did not settle within --timeout ${args.timeout} ms: two looks that differ are not a look.`);

  // --- the texts, numbered in an order that does not depend on arrival -----------------------
  let inline;
  try { inline = await ask('[...document.querySelectorAll("style")].map((s) => s.textContent)'); } catch (err) { await unread(err); }
  const texts = [];
  inline.forEach((text, i) => { if (String(text).trim() !== '') texts.push({ kind: 'inline', from: `inline style ${i + 1}`, text: String(text) }); });
  for (const s of linked.map((l) => ({ ...l, hash: sha256(l.text) })).sort((a, b) => byText(a.from, b.from) || byText(a.hash, b.hash))) {
    texts.push({ kind: 'linked', from: s.from, text: s.text });
  }
  const work = mkdtempSync(path.join(tmpdir(), 'capture-url-'));
  const tidy = () => { try { rmSync(work, { recursive: true, force: true }); } catch { /* the system clears its temp folder */ } };
  process.on('exit', tidy);
  texts.forEach((t, i) => {
    t.file = `sheet-${String(i + 1).padStart(3, '0')}.css`;
    urlCapture.sheets.push({ file: t.file, kind: t.kind, from: t.from, bytes: Buffer.byteLength(t.text), sha256: sha256(t.text) });
  });
  const ran = await readSheets(work, 'sheets', texts.map((t) => [t.file, t.text]));
  if ((ran.status !== 0 && ran.status !== 6) || !ran.bundle?.codeCapture) { await close(); fail(`capture-code.mjs did not read the sheets (exit ${ran.status}): ${plain(ran.stderr)}`); }
  const codeCapture = ran.bundle.codeCapture;
  if (!ran.bundle.variableDefs) {
    await inconclusive(`no declared token of ${named} reaches a slot of a lock: ${urlCapture.sheets.length} sheet(s) read, ${codeCapture.counts.entries} declaration(s); codeCapture in the bundle says why for each.`, { codeCapture });
  }

  // --- the live check: a key is carried only when the root computes what the text declares ---
  const declared = ran.bundle.variableDefs;
  const variableDefs = {};
  const namesOf = new Map();
  for (const e of codeCapture.entries) if (e.key && e.key in declared) { if (!namesOf.has(e.key)) namesOf.set(e.key, new Set()); namesOf.get(e.key).add(e.name); }
  const keys = Object.keys(declared).sort();
  const schemeOf = (key) => (key.startsWith('color/dark/') ? 'dark' : 'light');
  urlCapture.live.checked = keys.length;
  const differs = [];   // { key, scheme, names: [{ name, live }] } for a key the page does not compute as declared
  try {
    for (const scheme of ['light', 'dark']) {
      const mine = keys.filter((k) => schemeOf(k) === scheme);
      if (mine.length === 0) continue;
      await within(left(), page.emulateMedia({ colorScheme: scheme }));
      const asked = mine.flatMap((key) => [...(namesOf.get(key) ?? [])].sort().map((name) => ({ key, name })));
      const values = await ask(`(() => { const cs = getComputedStyle(document.documentElement); return ${JSON.stringify(asked.map((a) => a.name))}.map((n) => String(cs.getPropertyValue(n))); })()`);
      const byKey = new Map();
      asked.forEach((a, i) => { if (!byKey.has(a.key)) byKey.set(a.key, []); byKey.get(a.key).push({ name: a.name, live: oneSpace(values[i]) }); });
      for (const key of mine) {
        const got = byKey.get(key) ?? [];
        if (got.length > 0 && got.every((g) => g.live === oneSpace(declared[key]))) variableDefs[key] = declared[key];
        else differs.push({ key, scheme, names: got });
      }
    }
  } catch (err) { await unread(err); }
  urlCapture.live.agreed = Object.keys(variableDefs).length;

  // --carry-live: for a LIGHT key the text and the page differ on, the value the page computes,
  // when the text itself declares that value for that name at the bare root (`:root` or `html`),
  // under one @supports condition the page's browser says it meets. That is the one case the flag
  // is for: a fallback first and a newer notation after it. A value the text declares under a
  // class or an attribute (a theme, whatever it is called), under @media or any other rule, or
  // nowhere at the root (a script set it) is never taken, and so no theme is filled with another. A dark key is never taken:
  // this script can tell the page to prefer dark and cannot know the page has answered.
  // The kind is judged by the same reader: the values are written as a sheet of their own and
  // read by capture-code, and one is taken only when it reaches the key it was read for with the
  // value the page gave. A value that could end its own declaration is never written there.
  const taken = new Set();
  if (args.carryLive && differs.length > 0) {
    const SAFE = /^[^{};\\\u0000-\u001f\u007f]+$/;
    // The scope of a declaration at the bare root: '' for `:root` or `html` alone, the condition
    // for one under a single @supports, null for anything else (a class, an attribute, @media,
    // @scope, @container, a spelling with an escape in it).
    const conditionOf = (scope) => {
      const m = /^(?:@supports (.+) )?(?::root|html)$/.exec(String(scope));
      if (!m || /[@\\]/.test(m[1] ?? '') || (m[1] !== undefined && !/^(\(|not\s|[\w-]+\()/.test(m[1]))) return null;
      return m[1] ?? '';
    };
    const atRoot = codeCapture.entries.filter((e) => e.syntax === 'css' && typeof e.raw === 'string' && conditionOf(e.scope) !== null);
    // A condition counts when the browser that drew the page says it holds.
    const conditions = [...new Set(atRoot.map((e) => conditionOf(e.scope)).filter((c) => c !== ''))];
    let holds = [];
    try { if (conditions.length > 0) holds = await ask(`${JSON.stringify(conditions)}.map((c) => { try { return CSS.supports(c) === true; } catch { return false; } })`); } catch (err) { await unread(err); }
    const held = new Set(conditions.filter((c, i) => holds[i] === true));
    // A value the text also declares for the name anywhere else (a class, another rule, a condition
    // not met) is not taken: the root may compute it for that reason, and not for this one.
    const elsewhere = new Map();   // name -> the values the text declares for it anywhere that does not count
    for (const e of codeCapture.entries) {
      if (typeof e.raw !== 'string') continue;
      const c = e.syntax === 'css' ? conditionOf(e.scope) : null;
      if (c === '' || (c !== null && held.has(c))) continue;
      if (!elsewhere.has(e.name)) elsewhere.set(e.name, new Set());
      elsewhere.get(e.name).add(oneSpace(e.raw));
    }
    const rootValues = new Map();   // name -> the values the text declares for it at the root, where the page is
    for (const e of atRoot) {
      const c = conditionOf(e.scope);
      if (c !== '' && !held.has(c)) continue;
      if (!rootValues.has(e.name)) rootValues.set(e.name, new Set());
      rootValues.get(e.name).add(oneSpace(e.raw));
    }
    const can = differs.filter((d) => d.scheme === 'light' && d.names.length > 0
      && d.names.every((n) => SAFE.test(n.live) && !n.live.includes('/*') && n.live.length <= MAX_LIVE && rootValues.get(n.name)?.has(n.live) && !elsewhere.get(n.name)?.has(n.live)));
    if (can.length > 0) {
      const sheet = `:root {\n${can.flatMap((d) => d.names.map((n) => `  ${n.name}: ${n.live};`)).join('\n')}\n}\n`;
      const liveDefs = (await readSheets(work, 'live', [['live.css', sheet]])).bundle?.variableDefs ?? {};
      for (const d of can) {
        if (!(d.key in liveDefs) || oneSpace(liveDefs[d.key]) !== d.names[0].live) continue;
        variableDefs[d.key] = liveDefs[d.key];
        taken.add(d.key);
        urlCapture.live.fromPage.push({ key: d.key, names: d.names.map((n) => n.name), scheme: d.scheme, declared: declared[d.key], live: liveDefs[d.key] });
      }
    }
  }
  for (const d of differs) {
    if (taken.has(d.key)) continue;
    for (const n of d.names) if (n.live !== oneSpace(declared[d.key])) urlCapture.live.disagreed.push({ key: d.key, name: n.name, scheme: d.scheme, declared: declared[d.key], live: n.live.slice(0, MAX_LIVE) });
  }
  urlCapture.live.disagreed.sort((a, b) => byText(a.key, b.key) || byText(a.name, b.name));
  urlCapture.live.fromPage.sort((a, b) => byText(a.key, b.key));
  // A lock holds a typography role whole or not at all.
  const roles = new Map();
  for (const key of Object.keys(variableDefs)) {
    const m = /^typography\/([^/]+)\/(.+)$/.exec(key);
    if (m) { if (!roles.has(m[1])) roles.set(m[1], []); roles.get(m[1]).push(m[2]); }
  }
  for (const [role, props] of [...roles].sort((a, b) => byText(a[0], b[0]))) {
    if (ROLE_NEEDS.every((p) => props.includes(p))) continue;
    const dropped = props.map((p) => `typography/${role}/${p}`).sort();
    for (const key of dropped) delete variableDefs[key];
    urlCapture.live.roleNotWhole.push({ role, dropped });
  }
  const whyLeft = landing.left();
  if (whyLeft) stop5(plain(whyLeft));
  landing.done();
  if (documents !== readAt) await inconclusive(MOVED, { codeCapture });

  const sorted = Object.fromEntries(Object.keys(variableDefs).sort().map((k) => [k, variableDefs[k]]));
  const carried = Object.keys(sorted).length;
  const set = urlCapture.live.disagreed.length;
  const fromPage = urlCapture.live.fromPage.length;
  if (carried === 0) {
    await inconclusive(`${urlCapture.live.checked} value(s) of ${named} were declared in its sheets and the live page computes none of them as declared; urlCapture.live.disagreed names each.`, { codeCapture });
  }
  clearTimeout(clock);
  await close();
  write({ variableDefs: sorted, codeCapture, urlCapture });

  const count = (kind) => urlCapture.sheets.filter((s) => s.kind === kind).length;
  const landedAt = urlCapture.landed ? `${urlCapture.landed.origin}${urlCapture.landed.path}` : named;
  console.log('capture-url · declared tokens of a live page, each checked against what its root computes');
  console.log(`  page:     ${named}${landedAt !== named ? ` (landed on ${landedAt})` : ''} · sandbox ${policy.sandbox} · ${urlCapture.hosts.length} host(s) asked`);
  console.log(`  sheets:   ${urlCapture.sheets.length} read (${count('linked')} linked, ${count('inline')} inline) · ${urlCapture.sheetsNotRead.length} not read`);
  console.log(`  tokens:   ${codeCapture.counts.entries} declared · ${urlCapture.live.checked} key(s) from the text · ${urlCapture.live.agreed} agreed by the live page · ${fromPage} taken from the page · ${carried} carried`);
  console.log(`  bundle:   ${outPath}`);
  if (fromPage > 0) console.error(`capture-url: note: ${fromPage} value(s) TAKEN FROM THE LIVE PAGE, not confirmed by the stylesheet (${CARRY_LIVE}); urlCapture.live.fromPage names each with what the text declared.`);
  if (set > 0 || urlCapture.live.roleNotWhole.length > 0) {
    console.error(`capture-url: note: ${set} declared value(s) the live page does not compute as declared were not carried${urlCapture.live.roleNotWhole.length ? `, and ${urlCapture.live.roleNotWhole.length} typography role(s) left incomplete were dropped whole` : ''}; urlCapture.live names each.`);
  }
  process.exit(0);
}

main().catch((err) => {
  fail(`stopped on an error it did not expect (${plain(err?.name ?? 'Error')}: ${plain(err?.message ?? err).slice(0, 200)}); nothing can be said of the page`);
});
