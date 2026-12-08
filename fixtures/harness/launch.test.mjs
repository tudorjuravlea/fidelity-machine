// How a script starts the browser (CONTRACT.md §Browser launch): one helper, scripts/launch-core.mjs.
//   node --test "fixtures/harness/*.test.mjs"
// Two things are pinned here. (1) The scan: no script in scripts/ starts a browser except through
// the helper, and the scan is proved able to fail on planted direct calls. (2) The helper's rules,
// with a launcher that records what it was asked for and starts nothing: a page that is not a
// local file or a loopback address is opened with the sandbox on and without the file-access
// argument, a sandbox that does not start stops the run unless the downgrade was accepted by
// name, and an accepted downgrade is recorded.
//
// What the scan cannot see: a browser started through a name it does not know (the browser type
// passed to another module and launched there, a method name built at run time). It reads the
// spellings below; the planted cases say which.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../../scripts/launch-core.mjs';

const { ACCEPT_NO_SANDBOX, launchBrowser, targetClass } = core;

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts');
const HELPER = 'launch-core.mjs';
const FILE_ACCESS = '--allow-file-access-from-files';

// --- (1) the scan ------------------------------------------------------------------------------
// A browser is started by a method of the browser type: launch, launchPersistentContext,
// launchServer. Read as a member (`x.launch`, `x?.launch`), as a quoted key (`x['launch']`) and
// as a name taken out of an object (`const { launch } = x`). The last one is wide on purpose: a
// local called `launch` filled from any object reads as the method, so a script names its
// launch record otherwise.
const STARTS = 'launch(?:PersistentContext|Server)?';
const DIRECT = [
  new RegExp(`\\??\\.\\s*${STARTS}\\b`, 'g'),
  new RegExp(`\\[\\s*['"\`]${STARTS}['"\`]\\s*\\]`, 'g'),
  new RegExp(`\\{[^{}]*\\b${STARTS}\\b[^{}]*\\}\\s*=(?!=)`, 'g'),
];
// Comments are taken out so that a sentence about launching is not read as a launch. Only what
// is a comment by where it stands: a line that begins with //, then a block that opens at the
// start of a line. A `/*` further along a line is as likely a string ('**/*') or a path in a
// line comment as a comment, and reading it as one swallows everything up to the next `*/`.
const withoutComments = (src) => src.replace(/^[ \t]*\/\/.*$/gm, '').replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, '');
const directLaunches = (src) => DIRECT.flatMap((re) => [...withoutComments(src).matchAll(re)].map((m) => m[0]));
const sourceOf = (f) => readFileSync(path.join(SCRIPTS, f), 'utf8');
const scripts = readdirSync(SCRIPTS).filter((f) => f.endsWith('.mjs')).sort();
const loadsBrowser = scripts.filter((f) => /(?:from\s+|import\(\s*)['"]playwright(?:-core)?['"]/.test(sourceOf(f)));

test('no script starts a browser except through the launch helper', () => {
  assert.ok(scripts.length >= 20, `found only ${scripts.length} scripts: the folder was not read`);
  for (const f of scripts.filter((name) => name !== HELPER)) {
    assert.deepEqual(directLaunches(sourceOf(f)), [], `${f} starts a browser itself: use launchBrowser from ${HELPER}`);
  }
});

test('every script that loads the browser package hands it to the helper, and the helper loads none', () => {
  assert.ok(loadsBrowser.length >= 3, `found only ${loadsBrowser.join(', ') || 'none'}: the pattern that finds them is wrong`);
  assert.ok(!loadsBrowser.includes(HELPER), 'the helper is given the browser type; it does not load the package');
  for (const f of loadsBrowser) assert.match(sourceOf(f), /\blaunchBrowser\(\s*chromium\b/, `${f} loads the browser package and never calls launchBrowser(chromium, …)`);
  assert.equal(directLaunches(sourceOf(HELPER)).length > 0, true, 'the helper is where the launch is');
});

test('the scan fails on planted direct calls (a call, a persistent context, a quoted key, a name taken out, a bound method)', () => {
  const clean = sourceOf('render.mjs');
  assert.deepEqual(directLaunches(clean), []);
  for (const plant of [
    'browser = await chromium.launch({ headless: true });',
    "const context = await chromium.launchPersistentContext(dir, { args: ['--no-sandbox'] });",
    "browser = await chromium['launch']();",
    'const { launch } = chromium;',
    'browser = await chromium?.launch();',
    'const start = chromium.launch.bind(chromium);',
    'const server = await chromium.launchServer();',
    'browser = await playwright.chromium\n  .launch();',
  ]) {
    assert.ok(directLaunches(`${clean}\n${plant}`).length > 0, `not caught: ${plant}`);
  }
});

// A `/*` is not always a comment: '**/*' in a string, scripts/*.mjs in a line comment, /kit/* in
// a message. A scan that takes one for a comment stops reading until the next `*/`, wherever
// that is. Every such place in every script gets a launch planted on the line after it.
test('a launch on the line after a string or a line comment holding /* is caught, in every script that has one', () => {
  assert.ok(directLaunches("const every = '**/*';\nbrowser = await chromium.launch();\n/* a real comment, later */\n").length > 0, "after '**/*'");
  assert.ok(directLaunches('// reads scripts/*.mjs\nbrowser = await chromium.launch();\n/* later */\n').length > 0, 'after a line comment holding /*');
  let places = 0;
  for (const f of scripts.filter((name) => name !== HELPER)) {
    const lines = sourceOf(f).split('\n');
    lines.forEach((line, i) => {
      // a /* with something before it on its line, on a line that is not itself inside a block comment
      if (!/\S.*\/\*/.test(line) || /^\s*(?:\*|\/\*)/.test(line)) return;
      places += 1;
      const planted = [...lines.slice(0, i + 1), 'chromium.launch({ headless: true });', ...lines.slice(i + 1)].join('\n');
      assert.ok(directLaunches(planted).length > 0, `${f}:${i + 2}: a launch planted after "${line.trim().slice(0, 60)}" is not seen`);
    });
  }
  assert.ok(places >= 5, `only ${places} such places found: the pattern that finds them is wrong`);
});

test('the scan reads the scripts, not what is left of them: at least 95% of each one\'s code lines reach it', () => {
  // counted another way than the scan strips: a line that is not blank and does not begin as a comment
  const codeLines = (src) => src.split('\n').filter((l) => l.trim() && !/^\s*(?:\/\/|\/\*|\*)/.test(l)).length;
  const readLines = (src) => withoutComments(src).split('\n').filter((l) => l.trim()).length;
  for (const f of scripts) {
    const src = sourceOf(f);
    const share = readLines(src) / codeLines(src);
    assert.ok(share >= 0.95, `${f}: the scan reads ${(share * 100).toFixed(1)}% of its code lines`);
  }
});

test('the scan leaves alone what is not a launch: the helper\'s call, a function of that name, the word in a message or a comment', () => {
  assert.deepEqual(directLaunches([
    'const { browser, policy: launchPolicy } = await launchBrowser(chromium, { target: url });',
    'async function launch(L) { return launchBrowser(chromium, { target: L.url }); }',
    'const S = await launch(L);',
    'fail(5, `could not launch pinned Chromium: ${err.message}`);',
    '// chromium.launch({ headless: true }) is what this replaced',
    'const report = { launch: policy, relaunch: false };',
  ].join('\n')), []);
});

// --- (2) the helper's rules ----------------------------------------------------------------------
// A launcher that starts nothing: it records the options of every call and fails when told to.
function recorder(failsWhen = () => false) {
  const calls = [];
  const launch = async (options) => {
    calls.push(options);
    if (failsWhen(options, calls.length)) throw new Error('browserType.launch: No usable sandbox! (stand-in)\nCall log:\n  - second line');
    return { standIn: true };
  };
  return { calls, launch };
}
const REMOTE = 'https://prototype.example.com/screen';
const sandboxed = (options) => options.chromiumSandbox === true;

test('what counts as local: a file on this machine, and http(s) on a loopback address', () => {
  for (const url of ['file:///work/capture/home.html', 'file:///work/capture/home.html?tool&t=2#x', 'http://localhost:5173/', 'HTTP://LOCALHOST/', 'http://127.0.0.1:8080/x',
    'http://127.9.9.9/', 'http://[::1]:5173/', 'https://app.localhost/']) {
    assert.equal(targetClass(url), 'local', url);
  }
});

test('everything else is remote, and so is whatever cannot be read as an address', () => {
  for (const url of [REMOTE, 'http://192.168.1.10/', 'http://10.0.0.5:3000/', 'http://0.0.0.0:8080/', 'http://127.0.0.1.example.com/', 'http://localhost.example.com/',
    'http://localhost@example.com/', 'http://notlocalhost/', 'http://[::]/', 'http://[::ffff:127.0.0.1]/', 'file://fileserver/share/home.html', 'ws://localhost/', 'about:blank', 'data:text/html,x',
    'javascript:void 0', 'home.html', '', undefined, null]) {
    assert.equal(targetClass(url), 'remote', String(url));
  }
});

test('a local target is launched as it always was, and the record says the sandbox is off', async () => {
  const r = recorder();
  const { browser, policy } = await launchBrowser(r, { target: 'file:///work/capture/home.html', channel: 'chromium', fileAccess: true, args: ['--disable-gpu-rasterization'] });
  assert.deepEqual(r.calls, [{ headless: true, channel: 'chromium', chromiumSandbox: false, args: [FILE_ACCESS, '--disable-gpu-rasterization'] }]);
  assert.deepEqual(policy, { target: 'local', sandbox: 'off', fileAccess: true, accepted: null });
  assert.deepEqual(browser, { standIn: true });
  const plain = recorder();
  const { policy: plainPolicy } = await launchBrowser(plain, { target: 'file:///work/capture/home.html' });
  assert.deepEqual(plain.calls, [{ headless: true, chromiumSandbox: false, args: [] }], 'no channel and no file access unless the caller asks');
  assert.deepEqual(plainPolicy, { target: 'local', sandbox: 'off', fileAccess: false, accepted: null }, 'and the record says what was given, not what could have been');
});

test('the file-access argument is for a file: a page on a loopback address is local and does not get it', async () => {
  for (const target of ['http://localhost:3000/', 'http://127.0.0.1:5173/x', 'https://app.localhost/']) {
    const r = recorder();
    const { policy } = await launchBrowser(r, { target, channel: 'chromium', fileAccess: true });
    assert.deepEqual(r.calls, [{ headless: true, channel: 'chromium', chromiumSandbox: false, args: [] }], target);
    assert.deepEqual(policy, { target: 'local', sandbox: 'off', fileAccess: false, accepted: null }, target);
  }
  assert.deepEqual(['file:///work/home.html', 'http://localhost:3000/', 'http://[::1]/', REMOTE, 'not an address'].map((u) => core.targetKind(u)),
    ['file', 'loopback', 'loopback', 'remote', 'remote'], 'three kinds of page, each started its own way');
});

test('a remote target is opened with the sandbox on and never gets the file-access argument', async () => {
  const r = recorder();
  const { policy } = await launchBrowser(r, { target: REMOTE, channel: 'chromium', fileAccess: true, args: ['--disable-gpu-rasterization'] });
  assert.deepEqual(r.calls, [{ headless: true, channel: 'chromium', chromiumSandbox: true, args: ['--disable-gpu-rasterization'] }]);
  assert.deepEqual(policy, { target: 'remote', sandbox: 'on', fileAccess: false, accepted: null });
});

test('a sandbox that does not start stops the run: one launch, no second try, and the message says why and names the flag', async () => {
  const r = recorder(sandboxed);
  await assert.rejects(launchBrowser(r, { target: REMOTE, channel: 'chromium', fileAccess: true }), (err) => {
    assert.match(err.message, /No usable sandbox! \(stand-in\)/, 'the launcher\'s own reason is quoted');
    assert.doesNotMatch(err.message, /Call log|second line/, 'only its first line');
    assert.ok(err.message.includes(ACCEPT_NO_SANDBOX), 'the flag that accepts the downgrade is named');
    assert.ok(err.message.includes('prototype.example.com'), 'the page it refused to open is named');
    assert.match(err.message, /did not start when asked for its sandbox/, 'it says what was asked for; what broke is the launcher\'s own line');
    return true;
  });
  assert.equal(r.calls.length, 1, 'nothing was launched without the sandbox');
});

test('a refusal names the host and nothing else of the address: no password, no path, no query', async () => {
  for (const target of ['https://user:hunter2-secret@prototype.example.com/private/path?token=abc123', 'hunter2-secret: not an address at all']) {
    await assert.rejects(launchBrowser(recorder(sandboxed), { target }), (err) => {
      assert.doesNotMatch(err.message, /hunter2-secret|private\/path|abc123/, err.message);
      return true;
    });
    const { policy } = await launchBrowser(recorder(sandboxed), { target, acceptNoSandbox: true });
    assert.doesNotMatch(JSON.stringify(policy), /hunter2-secret|private\/path|abc123/, 'nor does the record of an accepted downgrade');
  }
});

test('with the downgrade accepted by name: the second launch has no sandbox and still no file access, and the record says so', async () => {
  const r = recorder(sandboxed);
  const { policy } = await launchBrowser(r, { target: REMOTE, channel: 'chromium', fileAccess: true, acceptNoSandbox: true });
  assert.equal(r.calls.length, 2);
  assert.deepEqual(r.calls[1], { headless: true, channel: 'chromium', chromiumSandbox: false, args: [] });
  assert.equal(policy.target, 'remote');
  assert.equal(policy.sandbox, 'off');
  assert.equal(policy.fileAccess, false);
  assert.ok(policy.accepted.includes(ACCEPT_NO_SANDBOX), policy.accepted);
  assert.match(policy.accepted, /No usable sandbox! \(stand-in\)/, 'the record keeps why the sandbox did not start');
});

test('accepting the downgrade does not switch the sandbox off where it starts', async () => {
  const r = recorder();
  const { policy } = await launchBrowser(r, { target: REMOTE, acceptNoSandbox: true });
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].chromiumSandbox, true);
  assert.deepEqual(policy, { target: 'remote', sandbox: 'on', fileAccess: false, accepted: null });
});

test('a browser that cannot start at all is that error, with or without the flag', async () => {
  const dead = () => true;
  await assert.rejects(launchBrowser(recorder(dead), { target: REMOTE, acceptNoSandbox: true }), /No usable sandbox/);
  const local = recorder(dead);
  await assert.rejects(launchBrowser(local, { target: 'file:///work/home.html', fileAccess: true }), (err) => {
    assert.doesNotMatch(err.message, new RegExp(ACCEPT_NO_SANDBOX), 'a local launch never offers the flag');
    return true;
  });
  assert.equal(local.calls.length, 1);
});

test('the helper passes on the arguments it knows and no other: anything else is refused before any launch', async () => {
  // Chromium reads a switch with one dash as well as with two, so a list of forbidden spellings is
  // never complete. The list is of what is allowed: the two raster switches motion.mjs renders with.
  for (const target of ['file:///work/home.html', REMOTE]) {
    for (const arg of ['--no-sandbox', '-no-sandbox', '--disable-setuid-sandbox', FILE_ACCESS, '-allow-file-access-from-files', '--no-sandbox=1',
      '--disable-web-security', '--single-process', '--no-zygote', '--disable-gpu-sandbox', '--disable-seccomp-filter-sandbox', '--disable-namespace-sandbox',
      '--remote-debugging-port=9222', '--disable-gpu-rasterization=1', ' --disable-gpu-rasterization', '']) {
      const r = recorder();
      await assert.rejects(launchBrowser(r, { target, args: ['--disable-gpu-rasterization', arg] }), (err) => err.message.includes(JSON.stringify(arg)), `${JSON.stringify(arg)} for ${target}`);
      assert.equal(r.calls.length, 0);
    }
    const r = recorder();
    await launchBrowser(r, { target, args: ['--disable-gpu-rasterization', '--disable-partial-raster'] });
    assert.deepEqual(r.calls[0].args, ['--disable-gpu-rasterization', '--disable-partial-raster'], 'the two it knows go through');
  }
});

// --- (3) where the page goes after the launch ------------------------------------------------------
// A stand-in for the browser's page: it keeps the listeners and lets a test fire them. Requests are
// heard where the browser tells of them first, on the context the page lives in.
function fakePage(at = 'about:blank', shared = { page: [], request: [] }) {
  const listeners = {};
  const main = { parentFrame: () => null, page: () => page };
  const ask = (url, navigation, frame) => { for (const fn of shared.request) fn({ url: () => url, isNavigationRequest: () => navigation, frame }); };
  const page = {
    at, closed: 0,
    on(name, fn) { (listeners[name] ??= []).push(fn); },
    // the context the page lives in, and a window the page opens in it
    context: () => ({ on(name, fn) { shared[name]?.push(fn); } }),
    opens(url) { const other = fakePage(url, shared); for (const fn of shared.page) fn(other); return other; },
    // a window the page opens asks for its address before the browser tells of the window: that
    // request has no frame to give yet, and says so by throwing
    asksForAWindow(url, { navigation = true } = {}) { ask(url, navigation, () => { throw new Error('Frame for this navigation request is not available'); }); },
    mainFrame: () => main,
    url: () => page.at,
    close: async () => { page.closed += 1; },
    navigated(url, frame = main) {
      if (frame === main) page.at = url;
      for (const fn of listeners.framenavigated ?? []) fn(frame === main ? Object.assign(main, { url: () => url }) : frame);
    },
    requested(url, { navigation = true, frame = main } = {}) { ask(url, navigation, () => frame); },
  };
  return page;
}
const LOCAL_POLICY = { target: 'local', sandbox: 'off', fileAccess: false, accepted: null };
const REMOTE_POLICY = { target: 'remote', sandbox: 'on', fileAccess: false, accepted: null };

test('a page that stays where its browser was started for is left alone, and where it is can be read', () => {
  const page = fakePage();
  const watch = core.watchLanding(page, LOCAL_POLICY);
  page.requested('http://127.0.0.1:5173/start');
  page.navigated('http://127.0.0.1:5173/start');
  page.requested('http://localhost:5173/next');
  page.navigated('http://localhost:5173/next?token=abc123');
  assert.equal(watch.left(), null);
  page.navigated('about:blank');
  assert.equal(watch.left(), null, 'a blank page is nobody\'s page');
  assert.equal(page.closed, 0);
  page.at = 'http://user:hunter2-secret@localhost:5173/next?token=abc123';
  assert.equal(watch.landed(), 'localhost:5173', 'the host, never the rest of the address');
  page.at = 'file:///work/capture/home.html';
  assert.equal(watch.landed(), 'file');
});

test('a local page whose main frame arrives at a remote address is stopped: the page is closed and the reason names the host', () => {
  const page = fakePage();
  const watch = core.watchLanding(page, LOCAL_POLICY);
  page.navigated('https://user:hunter2-secret@prototype.example.com/landed?token=abc123');
  assert.equal(page.closed, 1, 'the page is closed at once, not at the script\'s next step');
  assert.match(watch.left(), /prototype\.example\.com/);
  assert.match(watch.left(), /local/, 'it says what the browser was started for');
  assert.doesNotMatch(watch.left(), /hunter2-secret|landed|abc123/);
  page.navigated('http://localhost/back');
  assert.match(watch.left(), /prototype\.example\.com/, 'coming back does not undo it');
  assert.equal(page.closed, 1);
});

test('the request that would take the main frame away is enough: a redirect is seen before its page arrives', () => {
  const page = fakePage('http://127.0.0.1:5173/start');
  const watch = core.watchLanding(page, LOCAL_POLICY);
  page.requested(REMOTE);
  assert.equal(page.closed, 1);
  assert.match(watch.left(), /prototype\.example\.com/);
});

test('what is not a main frame going somewhere is not judged: a frame inside the page, a picture, a script, a font, a worker\'s request', () => {
  const page = fakePage('http://127.0.0.1:5173/start');
  const told = [];
  const watch = core.watchLanding(page, LOCAL_POLICY, { onLeft: (why) => told.push(why) });
  page.navigated(REMOTE, { url: () => REMOTE });
  page.requested(REMOTE, { navigation: true, frame: { parentFrame: () => page.mainFrame(), page: () => page } });
  for (const part of ['picture.png', 'part.js', 'font.woff2']) page.requested(`https://cdn.example.com/${part}`, { navigation: false });
  page.asksForAWindow(REMOTE, { navigation: false });
  const other = page.opens('http://localhost:5173/help');
  other.requested('https://cdn.example.com/picture.png', { navigation: false });
  other.requested(REMOTE, { navigation: true, frame: { parentFrame: () => other.mainFrame(), page: () => other } });
  assert.equal(watch.left(), null);
  assert.deepEqual([page.closed, other.closed, told.length], [0, 0, 0]);
});

test('a window is judged by the request for its address, before the browser has told of the window and before the address answers', () => {
  const page = fakePage('http://127.0.0.1:5173/start');
  const told = [];
  const watch = core.watchLanding(page, LOCAL_POLICY, { onLeft: (why) => told.push(why) });
  page.asksForAWindow('http://localhost:5173/help');
  assert.deepEqual([told.length, watch.left()], [0, null], 'a window on an address of the same class is nobody\'s business');
  page.asksForAWindow('https://user:hunter2-secret@prototype.example.com/popup?token=abc123');
  assert.equal(told.length, 1, 'told in the same step as the request was seen: no window was ever announced');
  assert.match(told[0], /opened a window/);
  assert.match(told[0], /prototype\.example\.com/);
  assert.doesNotMatch(told[0], /hunter2-secret|popup|abc123/);
  assert.equal(page.closed, 0, 'the page that stayed is not the one to close');
  assert.match(watch.left(), /opened a window/);
});

test('a request by the main frame of a window already open is the window\'s, not the page\'s: the window is closed and named as one', () => {
  const page = fakePage('http://127.0.0.1:5173/start');
  const watch = core.watchLanding(page, LOCAL_POLICY);
  const other = page.opens('http://localhost:5173/help');
  other.requested(REMOTE);
  assert.deepEqual([page.closed, other.closed], [0, 1]);
  assert.match(watch.left(), /opened a window/);
});

test('a page that left with no event seen is still caught when asked: the address it is at is read again', () => {
  const page = fakePage('http://127.0.0.1:5173/start');
  const watch = core.watchLanding(page, LOCAL_POLICY);
  page.at = REMOTE;
  assert.match(watch.left(), /prototype\.example\.com/);
  assert.equal(page.closed, 1);
});

test('the rule runs both ways: a remote page that arrives on this machine is not in the browser it was started for either', () => {
  const page = fakePage();
  const watch = core.watchLanding(page, REMOTE_POLICY);
  page.navigated('https://prototype.example.com/a');
  page.navigated('https://other.example.com/b');
  assert.equal(watch.left(), null, 'one remote address to another is the same class');
  page.navigated('http://localhost:8080/admin');
  assert.match(watch.left(), /localhost:8080/);
  assert.match(watch.left(), /remote/);
});

test('a page that moves between a local file and a loopback address stays in its class and is not stopped, either way', () => {
  for (const [from, to] of [['file:///work/capture/home.html', 'http://127.0.0.1:5173/next'], ['http://localhost:5173/', 'file:///work/capture/home.html']]) {
    const page = fakePage(from);
    const watch = core.watchLanding(page, LOCAL_POLICY);
    page.requested(to);
    page.navigated(to);
    assert.equal(watch.left(), null, `${from} to ${to}`);
    assert.equal(page.closed, 0);
  }
});

test('the caller is told the moment the page leaves, once, with the reason: it does not have to ask', () => {
  const page = fakePage('http://127.0.0.1:5173/start');
  const told = [];
  const watch = core.watchLanding(page, LOCAL_POLICY, { onLeft: (why) => told.push(why) });
  page.navigated('http://127.0.0.1:5173/next');
  assert.deepEqual(told, []);
  page.requested(REMOTE);
  assert.equal(told.length, 1, 'told in the same step as the request was seen');
  assert.match(told[0], /prototype\.example\.com/);
  page.navigated(REMOTE);
  watch.left();
  assert.equal(told.length, 1, 'once');
});

test('a window the page opens is held to the same class: one on another class is closed and counts as leaving, one of the same class is left alone', () => {
  const page = fakePage('http://127.0.0.1:5173/start');
  const told = [];
  const watch = core.watchLanding(page, LOCAL_POLICY, { onLeft: (why) => told.push(why) });
  const near = page.opens('http://localhost:5173/help');
  assert.deepEqual([near.closed, watch.left()], [0, null]);
  const far = page.opens('https://user:hunter2-secret@prototype.example.com/popup?token=abc123');
  assert.equal(far.closed, 1, 'the window is closed at once');
  assert.equal(told.length, 1);
  assert.match(told[0], /opened a window/);
  assert.match(told[0], /prototype\.example\.com/);
  assert.doesNotMatch(told[0], /hunter2-secret|popup|abc123/);
  assert.match(watch.left(), /prototype\.example\.com/);
});

test('a window that opens blank and then goes to another class is caught when it goes, by its request or by its arrival', () => {
  for (const how of ['requested', 'navigated']) {
    const page = fakePage('http://127.0.0.1:5173/start');
    const watch = core.watchLanding(page, LOCAL_POLICY);
    const other = page.opens('about:blank');
    assert.equal(watch.left(), null);
    other[how](REMOTE);
    assert.equal(other.closed, 1, how);
    assert.match(watch.left(), /opened a window/, how);
  }
});

test('once the caller says it is done, nothing later is judged', () => {
  const page = fakePage('http://127.0.0.1:5173/start');
  const told = [];
  const watch = core.watchLanding(page, LOCAL_POLICY, { onLeft: (why) => told.push(why) });
  watch.done();
  page.requested(REMOTE);
  page.navigated(REMOTE);
  page.asksForAWindow(REMOTE);
  page.opens(REMOTE);
  assert.deepEqual([told.length, page.closed, watch.left()], [0, 0, null]);
});

test('the scripts that take no screen address from a lock: verify.mjs knows no flag to hand on, and motion.mjs and eval-correction.mjs start the browser for a file they name', () => {
  const read = (f) => withoutComments(readFileSync(path.join(SCRIPTS, f), 'utf8'));
  assert.ok(!read('verify.mjs').includes(core.ACCEPT_NO_SANDBOX) && !/acceptNoSandbox|ACCEPT_NO_SANDBOX/.test(read('verify.mjs')), 'verify.mjs mentions the flag');
  for (const f of ['motion.mjs', 'eval-correction.mjs']) {
    const src = read(f);
    const calls = [...src.matchAll(/launchBrowser\(chromium, \{ target: ([^,}]+)/g)].map((m) => m[1].trim());
    assert.ok(calls.length >= 1, `${f}: no call found`);
    assert.equal((src.match(/launchBrowser\(/g) ?? []).length, calls.length, `${f}: a call this test cannot read`);
    for (const target of calls) {
      const isFile = /^pathToFileURL\(/.test(target) || new RegExp(`const ${target} = pathToFileURL\\(`).test(src);
      assert.ok(isFile, `${f} starts the browser for ${target}, which is not a file it names`);
    }
    assert.ok(!/acceptNoSandbox|ACCEPT_NO_SANDBOX/.test(src), `${f} takes the flag`);
  }
});

test('a bounded wait ends when its time is up, ends early when the thing settles, and never throws', async () => {
  const began = Date.now();
  await core.within(150, new Promise(() => {}));
  const waited = Date.now() - began;
  assert.ok(waited >= 140 && waited < 5000, `waited ${waited}ms for a promise that never settles`);
  const quick = Date.now();
  await core.within(60000, Promise.resolve());
  await core.within(60000, Promise.reject(new Error('the browser is gone')));
  assert.ok(Date.now() - quick < 5000, 'a settled promise is not waited on to the limit');
});
