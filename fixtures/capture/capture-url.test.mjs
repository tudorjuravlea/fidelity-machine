// capture-url: the design tokens a live page declares, read from the stylesheets that page loaded
// and carried only where the page's own root computes the same value.
//   node --test "fixtures/capture/*.test.mjs"
// Each case starts a server on a loopback address (a local page by the launch rule, so it runs
// wherever the pinned browser does), runs the real CLI at it and reads the bundle. What is
// asserted is exact: the keys carried, the values, the list each value that was not carried is
// named in, the hosts that were asked, and for a page that leaves the address it was named by,
// that nothing was written.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'capture-url.mjs');
const FIGMA = path.join(ROOT, 'scripts', 'capture-figma.mjs');
const TRACE = /^\s+at .+:\d+:\d+\)?$/m;

// A server on a loopback address. `routes` maps a path to a body (text/html unless it ends in
// .css), or to { status, headers, body }. Every request is counted by path.
function serve(routes, host = '127.0.0.1') {
  const hits = [];
  const server = http.createServer((req, res) => {
    const where = new URL(req.url, 'http://x').pathname;
    hits.push(req.url);
    const r = typeof routes === 'function' ? routes(where) : routes[where];
    if (r === undefined) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('nothing here'); return; }
    const o = typeof r === 'string' ? { body: r } : r;
    res.writeHead(o.status ?? 200, { 'content-type': where.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8', ...(o.headers ?? {}) });
    res.end(o.body ?? '');
  });
  return new Promise((ok) => server.listen(0, host, () => {
    const { port } = server.address();
    ok({ hits, port, origin: `http://${host}:${port}`, host: `${host}:${port}`, close: () => new Promise((done) => { server.closeAllConnections?.(); server.close(done); }) });
  }));
}

// One run of the real CLI, with a time limit: a capture that hangs is a failure, not a wait.
function cli(args, { timeout = 60000 } = {}) {
  return new Promise((ok) => {
    const child = spawn(process.execPath, [CLI, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    // asked to stop first, so that it takes its browser along; killed if it does not
    const timer = setTimeout(() => { child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 3000).unref(); }, timeout);
    child.on('close', (status, signal) => { clearTimeout(timer); ok({ status, signal, stdout, stderr }); });
  });
}
async function capture(url, { args = [], then = () => null } = {}) {
  const outDir = mkdtempSync(path.join(tmpdir(), 'capture-url-out-'));
  const outPath = path.join(outDir, 'capture.json');
  try {
    const r = await cli(['--url', url, '--out', outPath, ...args]);
    assert.equal(r.signal, null, `the capture did not finish in time: ${r.stderr}`);
    assert.ok([0, 2, 5, 6].includes(r.status), `exit ${r.status}: ${r.stderr}`);
    assert.doesNotMatch(r.stderr, TRACE, 'a stack trace is not a message');
    let bytes = null; let bundle = null;
    try { bytes = readFileSync(outPath, 'utf8'); bundle = JSON.parse(bytes); } catch { /* nothing was written */ }
    return { ...r, bytes, bundle, defs: bundle?.variableDefs ?? null, url: bundle?.urlCapture ?? null, extra: await then(outPath, outDir) };
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}
const page = (head, body = '<h1>Page</h1>') => `<!doctype html><html><head><meta charset="utf-8"><title>t</title>${head}</head><body>${body}</body></html>`;

const TOKENS = ':root {\n  --color-primary: #0A66C2;\n  --radius-control: 8px;\n  --space-4: 16px;\n}\n';
const PLAIN = { '/': page('<link rel="stylesheet" href="/tokens.css"><style>:root { --color-surface: #FFFFFF; }</style>'), '/tokens.css': TOKENS };

test('a page\'s declared tokens are read from the sheets it loaded, linked and inline, and each carried value is one its root computes', async () => {
  const s = await serve(PLAIN);
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.defs, { 'color/light/primary': '#0A66C2', 'color/light/surface': '#FFFFFF', 'radius/control': '8px', 'spacing/space-4': '16px' });
    assert.equal(r.url.reader, 'capture-url');
    assert.equal(r.url.rung, 3);
    assert.deepEqual(r.url.address, { origin: s.origin, path: '/' });
    assert.deepEqual(r.url.hosts, [s.host]);
    assert.deepEqual(r.url.sheets.map((x) => [x.kind, x.from]), [['inline', 'inline style 1'], ['linked', `${s.origin}/tokens.css`]]);
    assert.ok(r.url.sheets.every((x) => /^[0-9a-f]{64}$/.test(x.sha256) && x.bytes > 0 && /^sheet-\d{3}\.css$/.test(x.file)));
    assert.deepEqual(r.url.launch, { target: 'local', sandbox: 'off', fileAccess: false, accepted: null });
    assert.equal(r.url.settled, true);
    assert.deepEqual(r.url.viewport, { width: 1280, height: 800 });
    assert.equal(r.url.carryLive, false);
    assert.deepEqual({ checked: r.url.live.checked, agreed: r.url.live.agreed, disagreed: r.url.live.disagreed }, { checked: 4, agreed: 4, disagreed: [] });
    // where each value was declared is capture-code's record, by the sheet's file name
    const primary = r.bundle.codeCapture.entries.find((e) => e.name === '--color-primary');
    assert.deepEqual([primary.file, primary.line, primary.value], [r.url.sheets[1].file, 2, '#0A66C2']);
    assert.match(r.stdout, /capture-url/);
  } finally { await s.close(); }
});

test('the same page gives the same bytes, and the lock writer takes the bundle', async () => {
  const s = await serve(PLAIN);
  try {
    const a = await capture(`${s.origin}/`, {
      then: (outPath, outDir) => {
        const lock = path.join(outDir, 'lock', 'design-lock.json');
        mkdirSync(path.dirname(lock), { recursive: true });
        const w = spawnSync(process.execPath, [FIGMA, '--input', outPath, '--out', lock], { encoding: 'utf8', timeout: 30000 });
        return { status: w.status, stderr: w.stderr, lock: existsSync(lock) ? readFileSync(lock, 'utf8') : null };
      },
    });
    const b = await capture(`${s.origin}/`);
    assert.equal(a.status, 0, a.stderr);
    assert.equal(a.bytes, b.bytes, 'two reads of one page are one bundle');
    assert.equal(a.extra.status, 0, a.extra.stderr);
    assert.match(a.extra.lock, /#0A66C2/i);
  } finally { await s.close(); }
});

test('a query is asked for and never written down: not in the bundle, not on the terminal', async () => {
  const s = await serve(PLAIN);
  try {
    const r = await capture(`${s.origin}/?session=s3cr3t-value#part`);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(s.hits.includes('/?session=s3cr3t-value'), 'the address was asked for as given');
    for (const text of [r.bytes, r.stdout, r.stderr]) assert.doesNotMatch(text, /s3cr3t/);
    assert.deepEqual(r.url.address, { origin: s.origin, path: '/' });
  } finally { await s.close(); }
  // nor a stylesheet's query, nor the query of an address that did not load
  const q = await serve({ '/': page('<link rel="stylesheet" href="/tokens.css?key=s3cr3t-sheet"><link rel="stylesheet" href="/gone.css?key=s3cr3t-gone">'), '/tokens.css': TOKENS });
  try {
    const r = await capture(`${q.origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(q.hits.includes('/tokens.css?key=s3cr3t-sheet'));
    for (const text of [r.bytes, r.stdout, r.stderr]) assert.doesNotMatch(text, /s3cr3t/);
    const lost = await capture(`${q.origin}/nothing?session=s3cr3t-404`);
    assert.equal(lost.status, 5, lost.stderr);
    assert.doesNotMatch(lost.stderr + lost.stdout, /s3cr3t/);
  } finally { await q.close(); }
  const dead = await capture(`http://127.0.0.1:${q.port}/?session=s3cr3t-dead`);
  assert.equal(dead.status, 5, dead.stderr);
  assert.doesNotMatch(dead.stderr + dead.stdout, /s3cr3t/);
});

test('a value the live page does not agree with is not carried, and is listed with both values', async () => {
  const s = await serve({
    '/': page('<link rel="stylesheet" href="/tokens.css"><script>document.documentElement.style.setProperty("--color-primary", "#FF0000");</script>'),
    '/tokens.css': TOKENS,
  });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.defs, { 'radius/control': '8px', 'spacing/space-4': '16px' });
    assert.deepEqual(r.url.live.disagreed, [{ key: 'color/light/primary', name: '--color-primary', scheme: 'light', declared: '#0A66C2', live: '#FF0000' }]);
    assert.deepEqual([r.url.live.checked, r.url.live.agreed], [3, 2]);
    assert.match(r.stderr, /1 .*not carried/);
  } finally { await s.close(); }
});

test('a scope the page\'s root does not carry gives no value: declared in the text is not enough', async () => {
  const s = await serve({ '/': page('<style>:root { --space-2: 8px; } .light { --color-ink: #111111; } .dark { --color-ink: #EEEEEE; }</style>') });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.defs, { 'spacing/space-2': '8px' });
    assert.deepEqual(r.url.live.disagreed.map((d) => [d.key, d.scheme, d.declared, d.live]), [['color/dark/ink', 'dark', '#EEEEEE', ''], ['color/light/ink', 'light', '#111111', '']]);
  } finally { await s.close(); }
});

test('a dark value is checked with the page told to prefer dark', async () => {
  const s = await serve({ '/': page('<style>:root { --color-surface: #FFFFFF; } @media (prefers-color-scheme: dark) { :root { --color-surface: #000000; } }</style>') });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.defs, { 'color/dark/surface': '#000000', 'color/light/surface': '#FFFFFF' });
  } finally { await s.close(); }
});

test('a typography role that the live check leaves incomplete is dropped whole', async () => {
  const role = ':root { --font-body-family: Inter; --font-body-size: 16px; --font-body-weight: 400; --font-body-line-height: 1.5; --space-1: 4px; }';
  const s = await serve({ '/': page(`<style>${role}</style><script>document.documentElement.style.setProperty("--font-body-size", "18px");</script>`) });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.defs, { 'spacing/space-1': '4px' });
    assert.deepEqual(r.url.live.roleNotWhole, [{ role: 'body', dropped: ['typography/body/family', 'typography/body/line-height', 'typography/body/weight'] }]);
  } finally { await s.close(); }
});

test('a sheet from another host is read, and that host is on the record', async () => {
  const cdn = await serve({ '/t.css': { body: TOKENS, headers: { 'access-control-allow-origin': '*' } } }, 'localhost');
  const s = await serve({ '/': page(`<link rel="stylesheet" href="${cdn.origin}/t.css">`) });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.defs['color/light/primary'], '#0A66C2');
    assert.deepEqual(r.url.hosts, [s.host, cdn.host].sort());
    assert.deepEqual(r.url.sheets.map((x) => x.from), [`${cdn.origin}/t.css`]);
  } finally { await s.close(); await cdn.close(); }
});

test('a sheet that did not arrive is listed, and the values of the others are still checked and carried', async () => {
  const s = await serve({ '/': page('<link rel="stylesheet" href="/gone.css"><link rel="stylesheet" href="/tokens.css">'), '/tokens.css': TOKENS });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.url.sheetsNotRead, [{ from: `${s.origin}/gone.css`, reason: 'status 404' }]);
    assert.equal(Object.keys(r.defs).length, 3);
  } finally { await s.close(); }
});

// --- the guard: the page stays at the address it was named by ----------------------------------

test('an address that redirects to another host is not followed: exit 5, the host named, nothing written, that host never asked', async () => {
  const other = await serve(PLAIN, 'localhost');
  const s = await serve({ '/': { status: 302, headers: { location: `${other.origin}/` } } });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 5, r.stderr);
    assert.equal(r.bytes, null, 'no bundle');
    assert.match(r.stderr, new RegExp(`${other.host.replace('.', '\\.')}`));
    assert.match(r.stderr, /name that address/);
    assert.deepEqual(other.hits, [], 'the other host was not asked for anything');
  } finally { await s.close(); await other.close(); }
});

test('a redirect to another host at the end of a chain on the host is refused before it is sent too', async () => {
  const other = await serve(PLAIN, 'localhost');
  const s = await serve({ '/': { status: 302, headers: { location: '/hop' } }, '/hop': { status: 302, headers: { location: `${other.origin}/` } } });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 5, r.stderr);
    assert.equal(r.bytes, null, 'no bundle');
    assert.deepEqual(s.hits, ['/', '/hop']);
    assert.deepEqual(other.hits, []);
  } finally { await s.close(); await other.close(); }
});

test('a frame inside the page may be from another host: the page is not itself without it, and the host is on the record', async () => {
  const other = await serve({ '/in': page('<link rel="stylesheet" href="/f.css">'), '/f.css': ':root { --color-frame: #123456; }' }, 'localhost');
  const s = await serve({ '/': page(`<style>${TOKENS}</style>`, `<iframe src="${other.origin}/in"></iframe>`) });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.url.hosts, [s.host, other.host].sort());
    assert.ok(other.hits.includes('/f.css'), 'the frame loaded its own sheet');
    assert.deepEqual(r.url.sheets.map((x) => x.kind), ['inline'], 'a sheet of a frame is not a sheet of the page');
    assert.equal(r.bundle.codeCapture.entries.some((e) => e.name === '--color-frame'), false);
  } finally { await s.close(); await other.close(); }
});

test('a window the page opens on another host ends the run too', async () => {
  const other = await serve(PLAIN, 'localhost');
  const s = await serve({ '/': page(`<style>${TOKENS}</style><script>window.open(${JSON.stringify(`${other.origin}/`)});</script>`) });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 5, r.stderr);
    assert.equal(r.bytes, null, 'no bundle');
    assert.match(r.stderr, new RegExp(other.host.replace('.', '\\.')));
  } finally { await s.close(); await other.close(); }
});

test('a bundle already at --out is gone after a run that wrote nothing', async () => {
  const s = await serve({ '/': { status: 302, headers: { location: 'http://localhost:9/' } } });
  const dir = mkdtempSync(path.join(tmpdir(), 'capture-url-old-'));
  try {
    const out = path.join(dir, 'capture.json');
    writeFileSync(out, '{"variableDefs":{"color/light/old":"#000000"}}');
    const r = await cli(['--url', `${s.origin}/`, '--out', out]);
    assert.equal(r.status, 5, r.stderr);
    assert.equal(existsSync(out), false, 'an older capture is not left where this one was expected');
  } finally { await s.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('a page that sends itself to another host after it loaded is stopped the same way', async () => {
  const other = await serve(PLAIN, 'localhost');
  const s = await serve({ '/': page(`<style>${TOKENS}</style><script>setTimeout(() => { location.href = ${JSON.stringify(`${other.origin}/`)}; }, 50);</script>`) });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 5, r.stderr);
    assert.equal(r.bytes, null, 'no bundle');
    assert.deepEqual(other.hits, []);
  } finally { await s.close(); await other.close(); }
});

test('a redirect that stays on the host is followed, and the path on the record is where the page landed', async () => {
  const s = await serve({ ...PLAIN, '/': { status: 302, headers: { location: '/home' } }, '/home': PLAIN['/'] });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.url.address, { origin: s.origin, path: '/' });
    assert.deepEqual(r.url.landed, { origin: s.origin, path: '/home' });
  } finally { await s.close(); }
});

// --- could not look ------------------------------------------------------------------------------

test('a page that declares no token is inconclusive: exit 6, and the bundle holds no variableDefs', async () => {
  const s = await serve({ '/': page('<style>body { margin: 0; color: #222222; }</style>') });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 6, r.stderr);
    assert.equal(r.defs, null);
    assert.equal(r.url.reader, 'capture-url');
    assert.match(r.stderr, /exit 6 = inconclusive/);
  } finally { await s.close(); }
});

test('a page where every declared token is disowned by the live page is inconclusive, not empty-handed success', async () => {
  const s = await serve({ '/': page('<style>.light { --color-ink: #111111; }</style>') });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 6, r.stderr);
    assert.equal(r.defs, null);
    assert.equal(r.url.live.disagreed.length, 1);
  } finally { await s.close(); }
});

test('a page whose stylesheets never stop changing is inconclusive: two looks that differ are not a look', async () => {
  const grow = '<script>let n = 0; setInterval(() => { const s = document.createElement("style"); s.textContent = ":root { --space-" + (++n) + ": " + n + "px; }"; document.head.append(s); }, 100);</script>';
  const s = await serve({ '/': page(`<style>${TOKENS}</style>${grow}`) });
  try {
    const r = await capture(`${s.origin}/`, { args: ['--timeout', '3000'] });
    assert.equal(r.status, 6, r.stderr);
    assert.equal(r.defs, null);
    assert.equal(r.url.settled, false);
    assert.match(r.stderr, /did not settle/);
  } finally { await s.close(); }
});

test('a page that does not load is exit 5 and writes nothing: no server, and an error status', async () => {
  const s = await serve({});
  const dead = `http://127.0.0.1:${s.port}/`;
  try {
    const missing = await capture(`${s.origin}/nothing`);
    assert.equal(missing.status, 5, missing.stderr);
    assert.match(missing.stderr, /404/);
    assert.equal(missing.bytes, null);
  } finally { await s.close(); }
  const r = await capture(dead);
  assert.equal(r.status, 5, r.stderr);
  assert.equal(r.bytes, null);
});

// --- a page that works against the reader --------------------------------------------------------

test('another port on the same machine is another host: refused, and never asked', async () => {
  const other = await serve(PLAIN);
  const s = await serve({ '/': { status: 302, headers: { location: `${other.origin}/` } } });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 5, r.stderr);
    assert.equal(r.bytes, null);
    assert.deepEqual(other.hits, []);
  } finally { await s.close(); await other.close(); }
});

test('a page that never gives the browser back ends the run by the clock: exit 5, nothing written', async () => {
  const s = await serve({ '/': page(`<style>${TOKENS}</style><script>addEventListener("load", () => setTimeout(() => { for (;;) {} }, 50));</script>`) });
  try {
    const started = Date.now();
    const r = await capture(`${s.origin}/`, { args: ['--timeout', '2000'] });
    assert.equal(r.status, 5, r.stderr);
    assert.equal(r.bytes, null);
    assert.match(r.stderr, /did not finish/);
    assert.ok(Date.now() - started < 20000, `took ${Date.now() - started} ms`);
  } finally { await s.close(); }
});

test('a stylesheet that never ends is not waited for past the clock: exit 6', async () => {
  const drip = (res) => { res.writeHead(200, { 'content-type': 'text/css' }); res.write(':root { --space-9: 36px; }\n'); const t = setInterval(() => { try { res.write('/* x */\n'); } catch { clearInterval(t); } }, 200); res.on('close', () => clearInterval(t)); };
  const server = http.createServer((req, res) => {
    if (req.url === '/drip.css') return drip(res);
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(page(`<style>${TOKENS}</style><script>addEventListener("load", () => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/drip.css"; document.head.append(l); });</script>`));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const r = await capture(`http://127.0.0.1:${server.address().port}/`, { args: ['--timeout', '2500'] });
    assert.equal(r.status, 6, r.stderr);
    assert.equal(r.defs, null);
    assert.equal(r.url.settled, false);
  } finally { server.closeAllConnections?.(); await new Promise((done) => server.close(done)); }
});

test('a page that opens dialogs without end cannot turn the exit into 1 or print a trace', async () => {
  const s = await serve({ '/': page(`<style>${TOKENS}</style><script>addEventListener("load", () => { setInterval(() => { alert(1); }, 10); });</script>`) });
  try {
    for (let i = 0; i < 2; i++) {
      const r = await capture(`${s.origin}/`, { args: ['--timeout', '4000'] });
      assert.ok([0, 5, 6].includes(r.status), `exit ${r.status}: ${r.stderr}`);
      assert.doesNotMatch(r.stderr, /ProtocolError|node:internal/);
    }
  } finally { await s.close(); }
});

test('the reader does not run where the page can answer for it: a replaced getComputedStyle and querySelectorAll change nothing', async () => {
  const fake = '<script>const real = window.getComputedStyle; window.getComputedStyle = (e) => ({ getPropertyValue: (n) => n === "--color-primary" ? "#0A66C2" : real(e).getPropertyValue(n) });'
    + 'document.querySelectorAll = () => { throw new Error("\\u001b]0;TITLE\\u0007\\u001b[2Jall good\\r over"); };</script>';
  const s = await serve({ '/': page(`<style>:root { --color-primary: #0A66C2; --radius-control: 8px; }</style><style>@supports (color: lab(0 0 0)) { :root { --color-primary: lab(40 10 -50); } }</style>${fake}`) });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.defs, { 'radius/control': '8px' }, 'the value the root really computes is the lab() one');
    assert.equal(r.url.live.disagreed[0].live, 'lab(40 10 -50)');
    assert.equal(r.url.sheets.length, 2, 'the <style> elements were read');
    // eslint-disable-next-line no-control-regex
    assert.doesNotMatch(r.stderr + r.stdout, /[\u0000-\u0008\u000b-\u001f\u007f]/, 'no control character reaches the terminal');
  } finally { await s.close(); }
});

test('a page that moves to another page of its host is read where it lands, with that page\'s sheets only, every time', async () => {
  const s = await serve({
    '/': page('<link rel="stylesheet" href="/old.css"><meta http-equiv="refresh" content="0;url=/two">'),
    '/later': page('<link rel="stylesheet" href="/old.css"><script>addEventListener("load", () => setTimeout(() => { location.href = "/two"; }, 250));</script>'),
    '/two': page('<link rel="stylesheet" href="/new.css">'),
    '/old.css': ':root { --color-primary: #111111; }',
    '/new.css': ':root { --color-primary: #222222; }',
  });
  try {
    for (const start of ['/', '/later', '/', '/later']) {
      const r = await capture(`${s.origin}${start}`);
      assert.equal(r.status, 0, `${start}: ${r.stderr}`);
      assert.deepEqual(r.defs, { 'color/light/primary': '#222222' }, start);
      assert.deepEqual(r.url.sheets.map((x) => x.from), [`${s.origin}/new.css`], start);
      assert.deepEqual(r.url.landed, { origin: s.origin, path: '/two' });
    }
  } finally { await s.close(); }
});

test('a main frame sent to an address that is no page on any host ends the run', async () => {
  const s = await serve({ '/': page(`<style>${TOKENS}</style><script>addEventListener("load", () => { location.href = URL.createObjectURL(new Blob(["<h1>x</h1>"], { type: "text/html" })); });</script>`) });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 5, r.stderr);
    assert.equal(r.bytes, null);
  } finally { await s.close(); }
});

test('sheets are numbered by address, not by arrival; white space in a value is folded; a socket\'s host is on the record', async () => {
  const slow = (body, ms) => ({ body, ms });
  const routes = { '/a.css': slow(':root { --color-a: #AAAAAA; --shadow-card: 0   1px 2px   #000000; }', 400), '/b.css': slow(':root { --color-b: #BBBBBB; }', 0) };
  const server = http.createServer((req, res) => {
    const r = routes[req.url];
    if (r) { setTimeout(() => { res.writeHead(200, { 'content-type': 'text/css' }); res.end(r.body); }, r.ms); return; }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(page('<link rel="stylesheet" href="/b.css"><link rel="stylesheet" href="/a.css"><link rel="stylesheet" href="/b.css">', '<script>try { new WebSocket("ws://localhost:9/sock?x=s3cr3t"); } catch {}</script>'));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const r = await capture(`${origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.url.sheets.map((x) => x.from), [`${origin}/a.css`, `${origin}/b.css`]);
    assert.equal(r.defs['elevation/card'], '0 1px 2px #000000', 'the page computes it with the spaces it was written with, and that is the same value');
    assert.deepEqual(r.url.hosts, [`127.0.0.1:${server.address().port}`, 'localhost:9'].sort());
    assert.doesNotMatch(r.bytes, /s3cr3t/);
  } finally { server.closeAllConnections?.(); await new Promise((done) => server.close(done)); }
});

test('a sheet that answers with neither a body nor a redirect is listed, and so is one whose request failed', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/not-modified.css') { res.writeHead(304); return res.end(); }
    if (req.url === '/cut.css') { return req.socket.destroy(); }
    if (req.url === '/tokens.css') { res.writeHead(200, { 'content-type': 'text/css' }); return res.end(TOKENS); }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(page('<link rel="stylesheet" href="/not-modified.css"><link rel="stylesheet" href="/cut.css"><link rel="stylesheet" href="/tokens.css">'));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const r = await capture(`${origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.url.sheetsNotRead, [{ from: `${origin}/cut.css`, reason: 'the request failed' }, { from: `${origin}/not-modified.css`, reason: 'status 304' }]);
  } finally { server.closeAllConnections?.(); await new Promise((done) => server.close(done)); }
});

test('a live value is written down no longer than the bound', async () => {
  const s = await serve({ '/': page(`<style>${TOKENS}</style><script>document.documentElement.style.setProperty("--color-primary", "x".repeat(5000));</script>`) });
  try {
    const r = await capture(`${s.origin}/`);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.url.live.disagreed[0].live.length, 1000);
  } finally { await s.close(); }
});

test('something put at --out while the page is being read is left as it is: the bundle is not written over it, or through it', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/slow.css') { setTimeout(() => { res.writeHead(200, { 'content-type': 'text/css' }); res.end(TOKENS); }, 1500); return; }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(page('<link rel="stylesheet" href="/slow.css">'));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const dir = mkdtempSync(path.join(tmpdir(), 'capture-url-race-'));
  try {
    const out = path.join(dir, 'capture.json');
    const victim = path.join(dir, 'victim.txt');
    writeFileSync(victim, 'kept');
    const running = cli(['--url', `http://127.0.0.1:${server.address().port}/`, '--out', out]);
    await new Promise((ok) => setTimeout(ok, 700));
    symlinkSync(victim, out);
    const r = await running;
    assert.equal(r.status, 2, r.stderr);
    assert.equal(readFileSync(victim, 'utf8'), 'kept');
    assert.match(r.stderr, /while the page was read/);
  } finally { server.closeAllConnections?.(); await new Promise((done) => server.close(done)); rmSync(dir, { recursive: true, force: true }); }
});

// --- --carry-live: the page's own value, taken and marked -------------------------------------

test('--carry-live takes the value the page computes where the text and the page differ, marks each one, and says so', async () => {
  const body = '<style>:root { --color-primary: #0A66C2; --radius-control: 8px; --color-odd: #111111; --color-gone: #333333; --radius-odd: 4px; }</style>'
    + '<style>@supports (color: lab(0 0 0)) { :root { --color-primary: lab(40 10 -50); --radius-odd: banana; } }</style>'
    + '<script>const r = document.documentElement; r.style.setProperty("--color-odd", "not a colour"); r.style.removeProperty("--color-gone"); r.style.setProperty("--color-gone", "");</script>'
    + '<style>.elsewhere { --color-far: #444444; } .light { --color-ink: #555555; }</style>';
  const s = await serve({ '/': page(body) });
  try {
    const strict = await capture(`${s.origin}/`);
    assert.equal(strict.status, 0, strict.stderr);
    assert.deepEqual(strict.defs, { 'color/light/gone': '#333333', 'radius/control': '8px' });
    assert.equal(strict.url.live.fromPage.length, 0);
    const r = await capture(`${s.origin}/`, { args: ['--carry-live'] });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.url.carryLive, true);
    assert.deepEqual(r.defs, { 'color/light/gone': '#333333', 'color/light/primary': 'lab(40 10 -50)', 'radius/control': '8px' });
    assert.deepEqual(Object.keys(r.defs), Object.keys(r.defs).sort(), 'the keys are written in order');
    assert.deepEqual(r.url.live.fromPage, [{ key: 'color/light/primary', names: ['--color-primary'], scheme: 'light', declared: '#0A66C2', live: 'lab(40 10 -50)' }]);
    // a value that is not of the key's kind, and a scope the root does not carry (an empty live value), stay not carried
    assert.deepEqual(r.url.live.disagreed.map((d) => [d.key, d.live]), [['color/light/ink', ''], ['color/light/odd', 'not a colour'], ['radius/odd', 'banana']]);
    assert.match(r.stderr, /1 value\(s\) TAKEN FROM THE LIVE PAGE/);
    assert.doesNotMatch(strict.stderr, /TAKEN FROM THE LIVE PAGE/);
  } finally { await s.close(); }
});

test('--carry-live cannot be used to write a declaration of the page\'s choosing: a live value that holds a block is not taken', async () => {
  const s = await serve({ '/': page(`<style>${TOKENS}</style><script>document.documentElement.style.setProperty("--color-primary", "#666666 { --radius-control: 99px; --color-evil: #777777; }");</script>`) });
  try {
    const r = await capture(`${s.origin}/`, { args: ['--carry-live'] });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.defs, { 'radius/control': '8px', 'spacing/space-4': '16px' });
    assert.deepEqual(r.url.live.fromPage, []);
  } finally { await s.close(); }
});

test('--carry-live never fills one theme with the other: a dark key is not taken, and a light key is not given the dark theme\'s value', async () => {
  const sheet = '<style>:root { --color-bg: #FFFFFF; --color-ink: #111111; --space-4: 16px; } .dark { --color-bg: #000000; --color-ink: #EEEEEE; }</style>';
  const follows = '<script>const m = matchMedia("(prefers-color-scheme: dark)"); const f = () => document.documentElement.classList.toggle("dark", m.matches); m.addEventListener("change", f); f();</script>';
  const s = await serve({
    '/': page(sheet),
    '/follows': page(sheet + follows),
    '/dark': `<!doctype html><html class="dark"><head><meta charset="utf-8"><title>t</title>${sheet}</head><body></body></html>`,
  });
  try {
    for (const where of ['/', '/follows']) {
      const r = await capture(`${s.origin}${where}`, { args: ['--carry-live'] });
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(r.defs, { 'color/light/bg': '#FFFFFF', 'color/light/ink': '#111111', 'spacing/space-4': '16px' }, where);
      assert.deepEqual(r.url.live.fromPage, [], where);
      assert.deepEqual(r.url.live.disagreed.map((d) => d.key), ['color/dark/bg', 'color/dark/ink'], where);
    }
    const dark = await capture(`${s.origin}/dark`, { args: ['--carry-live'] });
    assert.equal(dark.status, 0, dark.stderr);
    assert.deepEqual(dark.defs, { 'color/dark/bg': '#000000', 'color/dark/ink': '#EEEEEE', 'spacing/space-4': '16px' });
    assert.deepEqual(dark.url.live.fromPage, []);
  } finally { await s.close(); }
});

test('--carry-live takes only a value the text itself declares for the root: one a script sets, or one that is moving, is not taken', async () => {
  const s = await serve({
    '/set': page(`<style>${TOKENS}</style><script>document.documentElement.style.setProperty("--radius-control", "12px");</script>`),
    '/moving': page(`<style>${TOKENS}</style><script>let n = 20; setInterval(() => { document.documentElement.style.setProperty("--radius-control", (n++) + "px"); }, 20);</script>`),
  });
  try {
    for (const where of ['/set', '/moving']) {
      const r = await capture(`${s.origin}${where}`, { args: ['--carry-live'] });
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(r.defs, { 'color/light/primary': '#0A66C2', 'spacing/space-4': '16px' }, where);
      assert.deepEqual(r.url.live.fromPage, [], where);
    }
  } finally { await s.close(); }
});

test('--carry-live on a page that shows another theme takes nothing of that theme, whatever the theme is called and however it is written', async () => {
  const doc = (cls, css) => `<!doctype html><html class="${cls}"><head><meta charset="utf-8"><title>t</title><style>${css}</style></head><body></body></html>`;
  const routes = {
    '/newer': doc('dark', ':root{--color-bg:#FFFFFF;--space-4:16px} .dark{--color-bg:#000000} @supports (color: lab(0 0 0)){.dark{--color-bg:lab(2 0 0)}}'),
    '/twice': doc('dark', ':root{--color-bg:#FFFFFF;--space-4:16px} .dark{--color-bg:#000000} .dark.dark{--color-bg:#0A0A0A}'),
    '/short': doc('dark', ':root{--color-bg:#FFFFFF;--space-4:16px} .dark{--color-bg:#000}'),
    '/named': doc('theme-night', ':root{--color-bg:#FFFFFF;--space-4:16px} .theme-night{--color-bg:#000000}'),
    '/rooted': doc('theme-night', ':root{--color-bg:#FFFFFF;--space-4:16px} :root.theme-night{--color-bg:#000000} html.theme-night{--color-bg:#000000}'),
    '/other': doc('dark', ':root{--shadow-card:0 1px 2px #000000;--radius-control:8px;--space-4:16px} .dark{--shadow-card:none;--radius-control:12px}'),
    '/scheme': doc('', ':root{--color-bg:#FFFFFF;--space-4:16px} @media (prefers-color-scheme: light){:root{--color-bg:#EEEEEE}} @media (prefers-color-scheme: dark){:root{--color-bg:#000000}}'),
  };
  const BASE = ':root{--color-bg:#FFFFFF;--space-4:16px} .dark{--color-bg:#000000} ';
  // a root rule the page is not under, beside a theme class that gives the same value
  const wrapped = ['@scope (.dark){ :root{--color-bg:#000000} }', '@media print{:root{--color-bg:#000000}}', '@media (max-width: 1px){:root{--color-bg:#000000}}',
    '@supports not (color: red){:root{--color-bg:#000000}}', '@supports (color: nosuch(1)){:root{--color-bg:#000000}}', '@container (min-width: 1px){:root{--color-bg:#000000}}',
    '@starting-style{:root{--color-bg:#000000}}', '@media (prefers-color-s\\63heme: dark){ :root{--color-bg:#000000} }'];
  wrapped.forEach((w, i) => { routes[`/wrapped-${i}`] = doc('dark', BASE + w); });
  // a root rule the page meets and that does not win, beside a theme class that gives the same value
  routes['/order'] = doc('dark', '@supports (color: red){ :root{--color-bg:#000000} } ' + BASE);
  routes['/weaker'] = doc('dark', ':root{--color-bg:#FFFFFF;--space-4:16px} @supports (color: red){ html{--color-bg:#000000} } .dark{--color-bg:#000000}');
  routes['/bare'] = doc('dark', BASE + '@supports color: red{ :root{--color-bg:#000000} }');
  // the same, where the theme reaches the value by a name: nothing else in the text declares it
  routes['/bare-named'] = doc('dark', ':root{--color-bg:#FFFFFF;--space-4:16px} .dark{--k:#000000;--color-bg:var(--k)} @supports color: red{ :root{--color-bg:#000000} }');
  const s = await serve(routes);
  try {
    for (const where of Object.keys(routes)) {
      const r = await capture(`${s.origin}${where}`, { args: ['--carry-live'] });
      assert.equal(r.status, 0, `${where} ${r.stderr}`);
      assert.deepEqual(Object.keys(r.defs).filter((k) => !k.startsWith('color/dark/')), ['spacing/space-4'], where);
      assert.deepEqual(r.url.live.fromPage, [], where);
    }
  } finally { await s.close(); }
});

test('a key two names reach is carried only when both agree, and taken from the page only when both compute one value', async () => {
  const sheet = '<style>:root { --color-primary: #0A66C2; --colour-primary: #0A66C2; --space-4: 16px; }</style>';
  const s = await serve({
    '/second': page(`${sheet}<script>document.documentElement.style.setProperty("--colour-primary", "#FF0000");</script>`),
    '/split': page(`${sheet}<script>const r = document.documentElement.style; r.setProperty("--color-primary", "#00FF00"); r.setProperty("--colour-primary", "#FF0000");</script>`),
    '/both': page(`${sheet}<style>@supports (color: red) { :root { --color-primary: #FF0000; --colour-primary: #FF0000; } }</style>`),
    '/one': page(`${sheet}<style>@supports (color: red) { :root { --color-primary: #FF0000; } }</style><script>document.documentElement.style.setProperty("--colour-primary", "#FF0000");</script>`),
  });
  try {
    const second = await capture(`${s.origin}/second`);
    assert.deepEqual(second.defs, { 'spacing/space-4': '16px' });
    assert.deepEqual(second.url.live.disagreed.map((d) => d.name), ['--colour-primary']);
    const split = await capture(`${s.origin}/split`, { args: ['--carry-live'] });
    assert.deepEqual(split.defs, { 'spacing/space-4': '16px' });
    const both = await capture(`${s.origin}/both`, { args: ['--carry-live'] });
    assert.deepEqual(both.defs, { 'color/light/primary': '#FF0000', 'spacing/space-4': '16px' });
    assert.deepEqual(both.url.live.fromPage[0].names, ['--color-primary', '--colour-primary']);
    const one = await capture(`${s.origin}/one`, { args: ['--carry-live'] });
    assert.deepEqual(one.defs, { 'spacing/space-4': '16px' }, 'each name is held to what the text declares for it');
  } finally { await s.close(); }
});

test('a typography role dropped whole takes its values from the page with it: none stays listed as taken', async () => {
  const role = ':root { --font-body-family: Inter; --font-body-size: 16px; --font-body-weight: 400; --font-body-line-height: 1.5; --space-1: 4px; }';
  const s = await serve({ '/': page(`<style>${role}</style><style>@supports (color: red) { :root { --font-body-family: Roboto; } }</style><script>document.documentElement.style.setProperty("--font-body-size", "big");</script>`) });
  try {
    const r = await capture(`${s.origin}/`, { args: ['--carry-live'] });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.defs, { 'spacing/space-1': '4px' });
    assert.deepEqual(r.url.live.fromPage, []);
    assert.doesNotMatch(r.stderr, /TAKEN FROM THE LIVE PAGE/);
  } finally { await s.close(); }
});

test('only the white space CSS knows is folded: a value that ends in another kind of space does not agree', async () => {
  const s = await serve({ '/': page(`<style>${TOKENS}</style><script>document.documentElement.style.setProperty("--space-4", "16px\\u00a0");</script>`) });
  try {
    for (const args of [[], ['--carry-live']]) {
      const r = await capture(`${s.origin}/`, { args });
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(r.defs, { 'color/light/primary': '#0A66C2', 'radius/control': '8px' });
    }
  } finally { await s.close(); }
});

test('a page that asks to go somewhere and is given nothing has not moved: its sheets are still its sheets', async () => {
  const s = await serve({
    '/': page('<link rel="stylesheet" href="/tokens.css"><script>addEventListener("load", () => setTimeout(() => { location.href = "/nothing"; }, 150));</script>'),
    '/tokens.css': TOKENS,
    '/nothing': { status: 204 },
  });
  try {
    for (let i = 0; i < 3; i++) {
      const r = await capture(`${s.origin}/`);
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(r.url.sheets.map((x) => x.from), [`${s.origin}/tokens.css`]);
      assert.equal(Object.keys(r.defs).length, 3);
    }
  } finally { await s.close(); }
});

// --- usage -------------------------------------------------------------------------------------

test('usage errors are exit 2 and open nothing', async () => {
  const s = await serve(PLAIN);
  const dir = mkdtempSync(path.join(tmpdir(), 'capture-url-usage-'));
  try {
    const out = path.join(dir, 'c.json');
    const cases = [
      [['--out', out], /--url/],
      [['--url', `${s.origin}/`], /--out/],
      [['--url', 'ftp://example.com/x', '--out', out], /http/],
      [['--url', 'file:///etc/hosts', '--out', out], /capture-code/],
      [['--url', 'not an address', '--out', out], /http/],
      [['--url', `http://user:pw-9x@127.0.0.1:${s.port}/`, '--out', out], /name and a password/],
      [['--url', `${s.origin}/`, '--out', dir], /folder/],
      [['--url', `${s.origin}/`, '--out', out, '--timeout', 'soon'], /--timeout/],
      [['--url', `${s.origin}/`, '--out', out, '--nope'], /--nope/],
      [['--url', `${s.origin}/`, '--out', out, '--timeout', '0'], /--timeout/],
      [['--url', `${s.origin}/`, '--out', out, '--timeout', '600001'], /--timeout/],
      [[`--url=http://user:pw-9x@127.0.0.1:${s.port}/?token=pw-9x`, '--out', out], /unknown argument --url/],
      [[`http://user:pw-9x@127.0.0.1:${s.port}/`, '--out', out], /not a flag/],
    ];
    for (const [args, says] of cases) {
      const r = await cli(args);
      assert.equal(r.status, 2, `${args.join(' ')}: ${r.stderr}`);
      assert.match(r.stderr, says);
      assert.doesNotMatch(r.stderr, /pw-9x/, 'a password is never printed');
      assert.doesNotMatch(r.stderr, TRACE);
    }
    const link = path.join(dir, 'link.json');
    writeFileSync(path.join(dir, 'real.json'), 'kept');
    symlinkSync(path.join(dir, 'real.json'), link);
    const r = await cli(['--url', `${s.origin}/`, '--out', link]);
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /symlink/, 'the reason is the link, not what it points at');
    assert.equal(readFileSync(path.join(dir, 'real.json'), 'utf8'), 'kept', 'nothing is written through a link');
    assert.deepEqual(s.hits, [], 'no usage error reached the server');
    const help = await cli(['--help']);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /--url/);
  } finally { await s.close(); rmSync(dir, { recursive: true, force: true }); }
});
