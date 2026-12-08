// The launch rules, through the scripts a lock can point at a page that is not on this machine:
// render.mjs and operability-audit.mjs (CONTRACT.md §Browser launch).
//   node --test "fixtures/harness/*.test.mjs"
// Three machines are staged. The package imports and cannot launch (no-browser/): nothing reaches
// the network, so a made-up host can stand for a remote page. The sandbox cannot start
// (no-sandbox/): every other launch is the real browser, and every launch's options are logged.
// And this machine as it is. A page that is remote by the rule and reachable with no network is
// served here on the unspecified address (0.0.0.0), which is not a loopback address and which
// the operating system answers locally; where it does not, those tests say so and skip.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, '..', '..', 'scripts');
const HOOK = { 'cannot launch': path.join(HERE, 'no-browser', 'register.mjs'), 'no sandbox': path.join(HERE, 'no-sandbox', 'register.mjs') };
const FLAG = '--accept-no-sandbox';
const FILE_ACCESS = '--allow-file-access-from-files';
const PAGE = '<!doctype html><html lang="en" data-render-ready><head><meta charset="utf-8"><title>Launch test</title></head><body><button type="button">Save</button></body></html>';
// A page that is ready only if a file:// document may import a module: what the file-access argument is for.
const MODULE_PAGE = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Launch test</title></head><body><button type="button">Save</button><script type="module" src="./ready.js"></script></body></html>';
const SCREEN = { captureWidth: 320, captureHeight: 200, dpr: 1, colorScheme: 'light' };

// A page that is never ready where it is: its first script sends the main frame somewhere else.
const MOVING_PAGE = (to) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Launch test</title><script>location.replace(${JSON.stringify(to)});</script></head><body><button type="button">Save</button></body></html>`;

// A page that is ready, and whose main frame goes somewhere else a moment after an event: its own
// load, or the first move of the pointer (the audit moves it before it reads anything).
const LEAVING_PAGE = (to, when) => `<!doctype html><html lang="en" data-render-ready><head><meta charset="utf-8"><title>Launch test</title><script>addEventListener(${JSON.stringify(when)}, () => setTimeout(() => { location.href = ${JSON.stringify(to)}; }, 20), { once: true });</script></head><body><button type="button">Save</button></body></html>`;
// A page that is ready, stays, and opens a window on another address.
const OPENING_PAGE = (to) => `<!doctype html><html lang="en" data-render-ready><head><meta charset="utf-8"><title>Launch test</title><script>window.open(${JSON.stringify(to)});</script></head><body><button type="button">Save</button></body></html>`;
// A page that is ready, stays, and takes a picture, a script and a font from another address.
// It asks for the font itself, in its head: a font is otherwise fetched when text is first drawn,
// which a script that only reads the page does not have to wait for.
const PARTS_PAGE = (from) => `<!doctype html><html lang="en" data-render-ready><head><meta charset="utf-8"><title>Launch test</title><style>@font-face { font-family: Part; src: url(${from}part.woff2); } body { font-family: Part, sans-serif; }</style><script src="${from}part.js"></script><script>document.fonts.load("16px Part").catch(() => {});</script></head><body><img src="${from}part.png" alt="A part" width="1" height="1"><button type="button">Save</button></body></html>`;
const PART = {
  '/part.png': ['image/png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')],
  '/part.js': ['text/javascript', Buffer.from('document.documentElement.dataset.part = "ran";\n')],
  '/part.woff2': ['font/woff2', Buffer.alloc(0)],
};

const t = { dir: null, server: null, near: null, remote: null, host: null, reachable: false, asked: [], held: [] };

// One server, reached by two names: the loopback address (local by the rule) and the unspecified
// address (remote by the rule). /redirect and /moves start on the first and end on the second.
before(async () => {
  t.dir = mkdtempSync(path.join(tmpdir(), 'launch-cli-'));
  writeFileSync(path.join(t.dir, 'local.html'), MODULE_PAGE);
  writeFileSync(path.join(t.dir, 'ready.js'), "document.documentElement.setAttribute('data-render-ready', '');\n");
  t.server = http.createServer((req, res) => {
    t.asked.push(req.url);
    // an address that does not answer while a run lasts: the test lets go of it afterwards
    if (req.url === '/never-answers') { t.held.push(res); return undefined; }
    if (PART[req.url]) { res.writeHead(200, { 'content-type': PART[req.url][0], 'access-control-allow-origin': '*' }); return res.end(PART[req.url][1]); }
    if (req.url === '/redirect') { res.writeHead(302, { location: `${t.remote}landed-by-302` }); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    const later = /^\/later\/(load|mousemove)$/.exec(req.url);
    if (later) return res.end(LEAVING_PAGE(`${t.remote}landed-later`, later[1]));
    if (req.url === '/opens') return res.end(OPENING_PAGE(`${t.remote}landed-in-a-window`));
    if (req.url === '/opens-slow') return res.end(OPENING_PAGE(`${t.remote}never-answers`));
    if (req.url === '/parts') return res.end(PARTS_PAGE(t.remote));
    return res.end(req.url === '/moves' ? MOVING_PAGE(`${t.remote}landed-by-script`) : PAGE);
  });
  await new Promise((ok) => t.server.listen(0, '127.0.0.1', ok));
  t.near = `http://127.0.0.1:${t.server.address().port}/`;
  t.host = `0.0.0.0:${t.server.address().port}`;
  t.remote = `http://${t.host}/`;
  t.reachable = await new Promise((ok) => { http.get(t.remote, (res) => { res.resume(); ok(res.statusCode === 200); }).on('error', () => ok(false)); });
});
const letGo = () => { for (const res of t.held.splice(0)) res.destroy(); };
after(() => { letGo(); t.server?.close(); if (t.dir) rmSync(t.dir, { recursive: true, force: true }); });

function lockWith(screens, extra = {}) {
  const dir = mkdtempSync(path.join(t.dir, 'lock-'));
  const lock = path.join(dir, 'design-lock.json');
  writeFileSync(lock, JSON.stringify({ meta: { name: 'launch-test', ...extra }, ...extra, screens: screens.map((s) => ({ ...SCREEN, ...s })) }));
  return { dir, lock, log: path.join(dir, 'launches.ndjson') };
}
// Not spawnSync: the page is served by this process, which must stay free to answer.
function run(script, args, { state = null, log = null, dies = false, vars = {}, limit = 120000 } = {}) {
  const env = { ...process.env, ...vars, ...(state ? { NODE_OPTIONS: `--import ${pathToFileURL(HOOK[state]).href}` } : {}), ...(log ? { LAUNCH_LOG: log } : {}), ...(dies ? { SANDBOX_STAND_IN: 'dies' } : {}) };
  delete env.NODE_TEST_CONTEXT;
  return new Promise((done) => {
    const child = spawn(process.execPath, [path.join(SCRIPTS, script), ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    const began = Date.now();
    // the processes the script starts (the browser), asked for while it runs
    const started = new Set();
    const look = setInterval(() => {
      const r = spawnSync('pgrep', ['-P', String(child.pid)], { encoding: 'utf8' });
      for (const pid of (r.stdout ?? '').split('\n').filter(Boolean)) started.add(Number(pid));
    }, 100);
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), limit);
    child.on('close', (status, signal) => { clearTimeout(timer); clearInterval(look); done({ status, signal, out, ms: Date.now() - began, started: [...started] }); });
  });
}
const launches = (log) => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const noStack = (out) => assert.doesNotMatch(out, /^\s+at .+\(.+:\d+:\d+\)$/m, `a stack trace is not a message: ${out.slice(-400)}`);
// What each script writes, and where its launch record sits.
const REPORT = {
  'render.mjs': (dir, id) => path.join(dir, '.render', `${id}.geometry.json`),
  'operability-audit.mjs': (dir, id) => path.join(dir, '.report', `${id}.operable.json`),
};
const argsFor = (script, lock, id) => ['--lock', lock, '--screen', id];
// How often the leaving page is tried, how long one try may take, and the event after which the
// page leaves: past the load, and inside what the script then reads.
const LEAVES = 5;
const LEAVE_LIMIT = 60000;
const LEAVE_AFTER = { 'render.mjs': 'load', 'operability-audit.mjs': 'mousemove' };

for (const script of Object.keys(REPORT)) {
  test(`${script}, a remote page and a browser that cannot start: exit 5, the reason, the flag by name, nothing written`, async () => {
    const { dir, lock } = lockWith([{ id: 'far', url: 'https://prototype.example.invalid/screen' }]);
    const r = await run(script, argsFor(script, lock, 'far'), { state: 'cannot launch' });
    assert.equal(r.status, 5, r.out.slice(-400));
    assert.ok(r.out.includes(FLAG), `the message does not name ${FLAG}: ${r.out.slice(-400)}`);
    assert.match(r.out, /sandbox/);
    assert.match(r.out, /prototype\.example\.invalid/);
    noStack(r.out);
    assert.equal(existsSync(REPORT[script](dir, 'far')), false);
  });

  test(`${script}, a local file: launched as before (a file:// page may import a module) and the report records it`, async () => {
    const { dir, lock } = lockWith([{ id: 'near', url: '../local.html' }]);
    const r = await run(script, argsFor(script, lock, 'near'));
    assert.equal(r.status, 0, r.out.slice(-600));
    assert.deepEqual(json(REPORT[script](dir, 'near')).launch, { target: 'local', sandbox: 'off', fileAccess: true, accepted: null, landed: 'file' });
    assert.doesNotMatch(r.out, /sandbox/, 'nothing to say about a local page');
  });

  test(`${script}, a page on a loopback address: local, sandbox off, no file access (it is not a file), and the report says where it landed`, async () => {
    const { dir, lock, log } = lockWith([{ id: 'near', url: t.near }]);
    const r = await run(script, argsFor(script, lock, 'near'), { state: 'no sandbox', log });
    assert.equal(r.status, 0, r.out.slice(-600));
    assert.deepEqual(json(REPORT[script](dir, 'near')).launch, { target: 'local', sandbox: 'off', fileAccess: false, accepted: null, landed: new URL(t.near).host });
    assert.deepEqual(launches(log).map((o) => [o.chromiumSandbox, (o.args ?? []).includes(FILE_ACCESS)]), [[false, false]]);
  });

  // The class is read from the address in the lock. These two start on a loopback address and
  // end on one that is not: the page that arrives is not the page the browser was started for.
  for (const [route, how] of [['redirect', 'whose server redirects (302)'], ['moves', 'whose own script sends the main frame']]) {
    test(`${script}, a loopback address ${how} to a remote one: exit 5 naming the host, and nothing is written as a local page`, async () => {
      const { dir, lock } = lockWith([{ id: 'near', url: `${t.near}${route}` }]);
      const r = await run(script, argsFor(script, lock, 'near'));
      assert.equal(r.status, 5, r.out.slice(-600));
      assert.ok(r.out.includes(t.host), `the message does not name ${t.host}: ${r.out.slice(-400)}`);
      assert.match(r.out, /the page went to/);
      assert.doesNotMatch(r.out, /landed-by/, 'the host is named, not the rest of the address');
      noStack(r.out);
      assert.equal(existsSync(REPORT[script](dir, 'near')), false);
    });
  }

  // A page that leaves after it is ready leaves while the script is reading it. Closing a browser
  // whose page is in the middle of going somewhere may never finish, so the run must not wait for
  // that: it says why and ends, every time, and takes its browser with it.
  test(`${script}, a page that is ready and then leaves: exit 5 naming the host within the limit, ${LEAVES} times out of ${LEAVES}, and no browser is left behind`, async (ctx) => {
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (err) { return err.code === 'EPERM'; } };
    let seen = 0;
    for (let i = 0; i < LEAVES; i++) {
      const { dir, lock } = lockWith([{ id: 'near', url: `${t.near}later/${LEAVE_AFTER[script]}` }]);
      const r = await run(script, argsFor(script, lock, 'near'), { limit: LEAVE_LIMIT });
      assert.equal(r.signal, null, `run ${i + 1} did not end within ${LEAVE_LIMIT / 1000}s and was killed: ${r.out.slice(-300)}`);
      assert.equal(r.status, 5, `run ${i + 1}: ${r.out.slice(-600)}`);
      assert.ok(r.out.includes(t.host) && /the page went to/.test(r.out), `run ${i + 1}: ${r.out.slice(-400)}`);
      assert.equal(r.out.trim().split('\n').length, 1, `run ${i + 1}: one line, ${r.out}`);
      assert.equal(existsSync(REPORT[script](dir, 'near')), false);
      seen += r.started.length;
      for (let n = 0; n < 50 && r.started.some(alive); n++) await new Promise((ok) => setTimeout(ok, 100));
      assert.deepEqual(r.started.filter(alive), [], `run ${i + 1}: process(es) the script started are still running`);
    }
    if (process.platform !== 'win32') assert.ok(seen >= LEAVES, `only ${seen} started process(es) were seen in ${LEAVES} runs: the check on what is left behind saw nothing`);
    else ctx.diagnostic('what the script started could not be listed here');
  });

  test(`${script}, a page that opens a window on a remote address: the window is closed, exit 5 naming the host, nothing written`, async () => {
    const { dir, lock } = lockWith([{ id: 'near', url: `${t.near}opens` }]);
    const r = await run(script, argsFor(script, lock, 'near'), { limit: LEAVE_LIMIT });
    assert.equal(r.signal, null, r.out.slice(-300));
    assert.equal(r.status, 5, r.out.slice(-600));
    assert.ok(r.out.includes(t.host) && /opened a window/.test(r.out), r.out.slice(-400));
    assert.doesNotMatch(r.out, /landed-in/, 'the host is named, not the rest of the address');
    noStack(r.out);
    assert.equal(existsSync(REPORT[script](dir, 'near')), false);
  });

  // The browser tells of a new window only once its address has answered. The rule is held from
  // the request: here the address does not answer at all while the run lasts, so nothing in this
  // test depends on which of the two, the script or the answer, would have come first.
  test(`${script}, a page that opens a window on a remote address that has not answered: exit 5 naming the host on the request alone, nothing written`, async () => {
    const { dir, lock } = lockWith([{ id: 'near', url: `${t.near}opens-slow` }]);
    const r = await run(script, argsFor(script, lock, 'near'), { limit: LEAVE_LIMIT });
    const answered = t.held.length === 0 ? 'never asked for' : 'asked for and not answered';
    letGo();
    assert.equal(r.signal, null, r.out.slice(-300));
    assert.equal(r.status, 5, `the window's address was ${answered}: ${r.out.slice(-600)}`);
    assert.ok(r.out.includes(t.host) && /opened a window/.test(r.out), r.out.slice(-400));
    assert.doesNotMatch(r.out, /never-answers/, 'the host is named, not the rest of the address');
    assert.equal(r.out.trim().split('\n').length, 1, `one line: ${r.out}`);
    assert.equal(existsSync(REPORT[script](dir, 'near')), false);
  });

  // What the watch must not take for leaving: the parts a page that stays takes from elsewhere.
  test(`${script}, a local page that takes a picture, a script and a font from a remote address stays a local page: no window, no leaving, exit 0`, async () => {
    t.asked.length = 0;
    const { dir, lock } = lockWith([{ id: 'near', url: `${t.near}parts` }]);
    const r = await run(script, argsFor(script, lock, 'near'));
    assert.equal(r.status, 0, r.out.slice(-600));
    assert.doesNotMatch(r.out, /the page went to|opened a window/);
    for (const part of Object.keys(PART)) assert.ok(t.asked.includes(part), `${part} was not asked for: the page was not the one this test is about (${t.asked.join(' ')})`);
    assert.deepEqual(json(REPORT[script](dir, 'near')).launch, { target: 'local', sandbox: 'off', fileAccess: false, accepted: null, landed: new URL(t.near).host });
  });

  test(`${script}, a browser that starts sandboxed and is gone before a page can be opened: exit 5 in one line, not a setup error and not a stack`, async () => {
    const { dir, lock } = lockWith([{ id: 'far', url: 'https://prototype.example.invalid/screen' }]);
    const r = await run(script, argsFor(script, lock, 'far'), { state: 'no sandbox', dies: true });
    assert.equal(r.status, 5, r.out.slice(-600));
    assert.match(r.out, /could not open a page/);
    noStack(r.out);
    assert.equal(existsSync(REPORT[script](dir, 'far')), false);
  });

  test(`${script}, a remote page where the sandbox cannot start: exit 5 after one sandboxed attempt, and no launch without it`, async (ctx) => {
    if (!t.reachable) return ctx.skip('the unspecified address is not answered locally on this machine');
    const { dir, lock, log } = lockWith([{ id: 'far', url: t.remote }]);
    const r = await run(script, argsFor(script, lock, 'far'), { state: 'no sandbox', log });
    assert.equal(r.status, 5, r.out.slice(-400));
    assert.ok(r.out.includes(FLAG), r.out.slice(-400));
    noStack(r.out);
    assert.deepEqual(launches(log).map((o) => o.chromiumSandbox), [true], 'one launch, with the sandbox asked for');
    assert.equal(existsSync(REPORT[script](dir, 'far')), false);
  });

  // Only the flag, spelled whole, on the command line: not a longer or shorter spelling, not a
  // variable in the environment, not a field of the lock (which arrives with the design).
  test(`${script}, the downgrade is accepted by ${FLAG} on the command line and by nothing else: a near spelling is a usage error, the environment and the lock are not asked`, async () => {
    const { dir, lock, log } = lockWith([{ id: 'far', url: 'https://prototype.example.invalid/screen' }], { acceptNoSandbox: true });
    for (const near of ['--accept', `${FLAG}es`, `${FLAG}=1`]) {
      const r = await run(script, [...argsFor(script, lock, 'far'), near], { state: 'no sandbox', log });
      assert.equal(r.status, 2, `${near}: ${r.out.slice(-300)}`);
    }
    const vars = { ACCEPT_NO_SANDBOX: '1', FIDELITY_ACCEPT_NO_SANDBOX: '1', NO_SANDBOX: '1' };
    const r = await run(script, argsFor(script, lock, 'far'), { state: 'no sandbox', log, vars });
    assert.equal(r.status, 5, r.out.slice(-400));
    assert.deepEqual(launches(log).map((o) => o.chromiumSandbox), [true], 'one launch in all, with the sandbox asked for');
    assert.equal(existsSync(REPORT[script](dir, 'far')), false);
  });

  test(`${script}, the same page with ${FLAG}: it runs, never with the file-access argument, and the report and the terminal say the sandbox is off`, async (ctx) => {
    if (!t.reachable) return ctx.skip('the unspecified address is not answered locally on this machine');
    const { dir, lock, log } = lockWith([{ id: 'far', url: t.remote }]);
    const r = await run(script, [...argsFor(script, lock, 'far'), FLAG], { state: 'no sandbox', log });
    assert.equal(r.status, 0, r.out.slice(-600));
    const asked = launches(log);
    assert.deepEqual(asked.map((o) => o.chromiumSandbox), [true, false]);
    for (const o of asked) assert.ok(!(o.args ?? []).some((a) => a.includes('file-access')), `a remote page was given ${FILE_ACCESS}`);
    const { launch } = json(REPORT[script](dir, 'far'));
    assert.deepEqual({ target: launch.target, sandbox: launch.sandbox, fileAccess: launch.fileAccess, landed: launch.landed }, { target: 'remote', sandbox: 'off', fileAccess: false, landed: t.host });
    assert.ok(launch.accepted.includes(FLAG) && /No usable sandbox/.test(launch.accepted), launch.accepted);
    assert.match(r.out, /note: .*sandbox.*off/i, 'the downgrade is said on the terminal too');
  });

  test(`${script}, a remote page on this machine as it is: sandboxed, or stopped with exit 5; never opened unsandboxed unasked`, async (ctx) => {
    if (!t.reachable) return ctx.skip('the unspecified address is not answered locally on this machine');
    const { dir, lock } = lockWith([{ id: 'far', url: t.remote }]);
    const r = await run(script, argsFor(script, lock, 'far'));
    if (r.status === 5 && r.out.includes(FLAG)) { noStack(r.out); return; }
    if (r.status === 5 && /failed to load/.test(r.out)) return ctx.skip('this browser does not open the unspecified address');
    assert.equal(r.status, 0, r.out.slice(-600));
    assert.deepEqual(json(REPORT[script](dir, 'far')).launch, { target: 'remote', sandbox: 'on', fileAccess: false, accepted: null, landed: t.host });
  });
}

test('render.mjs, the same page under render.network "offline": refused as before for the parts it takes from elsewhere, and not as a page that left', async () => {
  t.asked.length = 0;
  const { dir, lock } = lockWith([{ id: 'near', url: `${t.near}parts` }], { render: { network: 'offline' } });
  const r = await run('render.mjs', argsFor('render.mjs', lock, 'near'));
  assert.equal(r.status, 5, r.out.slice(-600));
  assert.match(r.out, /OFFLINE RENDER REFUSED/);
  for (const part of Object.keys(PART)) assert.ok(r.out.includes(`${t.remote}${part.slice(1)}`), `${part} is not named: ${r.out.slice(-600)}`);
  assert.doesNotMatch(r.out, /the page went to|opened a window/);
  assert.deepEqual(t.asked.filter((u) => PART[u]), [], 'a refused part reached the server');
  assert.equal(existsSync(REPORT['render.mjs'](dir, 'near')), false);
});

test('operability-audit.mjs, a lock with a file, a loopback page and a remote one: each is opened by its own rule, in its own browser', async (ctx) => {
  if (!t.reachable) return ctx.skip('the unspecified address is not answered locally on this machine');
  const { dir, lock, log } = lockWith([{ id: 'file', url: '../local.html' }, { id: 'near', url: t.near }, { id: 'far', url: t.remote }, { id: 'file-again', url: '../local.html' }]);
  const r = await run('operability-audit.mjs', ['--lock', lock, FLAG], { state: 'no sandbox', log });
  assert.equal(r.status, 0, r.out.slice(-600));
  const launch = (id) => json(REPORT['operability-audit.mjs'](dir, id)).launch;
  assert.deepEqual(launch('file'), { target: 'local', sandbox: 'off', fileAccess: true, accepted: null, landed: 'file' });
  assert.deepEqual(launch('file-again'), launch('file'));
  assert.deepEqual(launch('near'), { target: 'local', sandbox: 'off', fileAccess: false, accepted: null, landed: new URL(t.near).host });
  assert.equal(launch('far').target, 'remote');
  // file · loopback · remote asked sandboxed · remote again after the accepted downgrade: four starts for four screens of three kinds
  assert.deepEqual(launches(log).map((o) => [o.chromiumSandbox, (o.args ?? []).includes(FILE_ACCESS)]), [[false, true], [false, false], [true, false], [false, false]]);
});

test('the stand-in does what it says: a launch that asks for the sandbox fails, any other is the real browser', async () => {
  const probe = [
    'const { chromium } = await import("playwright");',
    'try { await chromium.launch({ chromiumSandbox: true }); console.log("SANDBOXED"); } catch (e) { console.log("REFUSED " + e.message.split("\\n")[0]); }',
    'const b = await chromium.launch({ channel: "chromium" }); console.log("LAUNCHED " + (await b.version())); await b.close();',
  ].join('\n');
  const env = { ...process.env, NODE_OPTIONS: `--import ${pathToFileURL(HOOK['no sandbox']).href}` };
  delete env.NODE_TEST_CONTEXT;
  const out = await new Promise((done) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', probe], { env, cwd: path.join(HERE, '..', '..'), stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    child.stdout.on('data', (d) => { text += d; });
    child.stderr.on('data', (d) => { text += d; });
    child.on('close', () => done(text));
  });
  assert.match(out, /REFUSED .*No usable sandbox/, out);
  assert.match(out, /LAUNCHED \d+\./, out);
});
