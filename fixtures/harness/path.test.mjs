// A path that comes with a lock or a request, turned into an open file (CONTRACT.md §Files read by
// path): scripts/path-core.mjs, and the one reader that uses it, the server of `motion.mjs serve`.
//   node --test "fixtures/harness/*.test.mjs"
// Real folders and real symlinks, made fresh in a temp folder. A file holding a marker stands for
// a secret; whatever the helper returns and whatever the server answers is searched for the
// marker and for its base64, and neither may ever be there.
//
// What this cannot stage: a swap between two system calls made by another process. The identity
// check is driven by swapping the file from inside the open call; the window Node cannot close
// (a folder on the path replaced and put back around the open) is named in the helper's header.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openContained } from '../../scripts/path-core.mjs';

const ENGINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MOTION = path.join(ENGINE, 'scripts', 'motion.mjs');
const SECRET = 'MARKER-4f1c-not-for-any-output';
const SECRET_B64 = Buffer.from(SECRET).toString('base64');
const PICTURE = Buffer.from('89504e470d0a1a0a-a-picture-stand-in');
const IMAGES = ['.png', '.jpg', '.svg'];
const CAP = 64;
const posix = process.platform !== 'win32';

const t = { root: null, base: null };
const inBase = (...p) => path.join(t.base, ...p);
const open = (rel, base = t.base, opts = {}) => openContained(base, rel, { extensions: IMAGES, maxBytes: CAP, ...opts });
// Everything an opened file gives back, read to its end, and the descriptor closed.
function drain(found) {
  if (found.fd === undefined) return null;
  try { return fs.readFileSync(found.fd); } finally { fs.closeSync(found.fd); }
}
const clean = (value, what) => {
  const text = Buffer.isBuffer(value) ? value.toString('latin1') : JSON.stringify(value);
  assert.ok(!text.includes(SECRET) && !text.includes(SECRET_B64), `${what} carries the secret`);
};
// A refusal: no descriptor, the reason asked for, and nothing of the secret in what came back.
function refused(found, reason, what) {
  assert.equal(found.fd, undefined, `${what}: a file was opened`);
  assert.equal(found.refused, reason, `${what}: ${JSON.stringify(found)}`);
  clean(found, what);
}

before(() => {
  t.root = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'path-core-')));
  t.base = path.join(t.root, 'assets');
  for (const d of ['assets/sub', 'assets/x.png', 'assets-evil', 'outside']) fs.mkdirSync(path.join(t.root, d), { recursive: true });
  fs.writeFileSync(inBase('real.png'), PICTURE);
  fs.writeFileSync(inBase('sub', 'DEEP.PNG'), PICTURE);
  fs.writeFileSync(inBase('..two-dots.png'), PICTURE);
  fs.writeFileSync(inBase('at-cap.png'), Buffer.alloc(CAP, 1));
  fs.writeFileSync(inBase('over-cap.png'), Buffer.alloc(CAP + 1, 1));
  fs.writeFileSync(inBase('.env'), SECRET);
  fs.writeFileSync(inBase('notes'), SECRET);
  fs.writeFileSync(path.join(t.root, 'assets-evil', 'x.png'), SECRET);
  fs.writeFileSync(path.join(t.root, 'outside', 'secret.png'), SECRET);
  fs.symlinkSync(inBase('.env'), inBase('hero.png'));
  fs.symlinkSync(inBase('real.png'), inBase('alias.png'));
  fs.symlinkSync(path.join(t.root, 'outside', 'secret.png'), inBase('out.png'));
  fs.symlinkSync(path.join(t.root, 'outside'), inBase('away'), 'dir');
  fs.symlinkSync(t.base, path.join(t.root, 'base-link'), 'dir');
});
after(() => { if (t.root) fs.rmSync(t.root, { recursive: true, force: true }); });

test('a listed file inside the base is opened: its real path, its size, its bytes', () => {
  const found = open('real.png');
  assert.equal(found.file, inBase('real.png'));
  assert.equal(found.size, PICTURE.length);
  assert.deepEqual(drain(found), PICTURE);
  assert.deepEqual(drain(open('./sub/DEEP.PNG')), PICTURE, 'a type is a type in either case');
  assert.deepEqual(drain(open('alias.png')), PICTURE, 'a link to a listed file inside the base is that file');
  const uncapped = open('alias.png', t.base, { maxBytes: Infinity });
  assert.equal(uncapped.file, inBase('real.png'), 'and it answers with where the file really is');
  drain(uncapped);
});

test('a file whose name starts with two dots is inside; the test is on a folder, not on a prefix', () => {
  assert.deepEqual(drain(open('..two-dots.png')), PICTURE);
});

test('a folder beside the base whose name starts like it is outside', () => {
  refused(open('../assets-evil/x.png'), 'outside', 'the sibling folder');
  refused(open(path.join(t.root, 'assets-evil', 'x.png')), 'outside', 'the sibling folder by its full path');
});

test('a path that leaves the base is refused before the disk is asked, so it cannot say what exists out there', () => {
  refused(open('../outside/secret.png'), 'outside', 'a file that exists outside');
  refused(open('../outside/no-such-file.png'), 'outside', 'a file that does not exist outside');
  refused(open(path.join(t.root, 'outside', 'secret.png')), 'outside', 'an absolute path');
  refused(open('..'), 'outside', 'the folder above, asked for by nothing but its two dots');
  refused(open('sub/../..'), 'outside', 'the folder above, the long way');
});

test('a name the disk will not take is unreadable, not missing: the two are different answers', () => {
  refused(open('hero.png\0.env'), 'unreadable', 'a name with a NUL in it');
  refused(open(`${'a'.repeat(5000)}.png`), 'unreadable', 'a name longer than a name can be');
});

test('a link inside the base that leads out is refused, as a file and as a folder on the way', () => {
  refused(open('out.png'), 'outside', 'a link to a file outside');
  refused(open('away/secret.png'), 'outside', 'a file under a linked folder');
});

test('the type is read from the real file: a link named like a picture that points at a secret is refused', () => {
  refused(open('hero.png'), 'type', 'hero.png → .env');
});

test('a file of a type the caller did not list is refused, with or without an extension', () => {
  refused(open('.env'), 'type', '.env');
  refused(open('notes'), 'type', 'a file with no extension');
  refused(open('real.png', t.base, { extensions: ['.svg'] }), 'type', 'a picture the caller did not list');
});

test('a folder is said to be a folder, even one named like a picture, and is never opened', () => {
  assert.deepEqual(open('x.png'), { directory: inBase('x.png') });
  assert.deepEqual(open('.'), { directory: t.base });
});

test('a file over the cap is refused, one at the cap is read', () => {
  refused(open('over-cap.png'), 'too-large', 'one byte over');
  assert.equal(drain(open('at-cap.png')).length, CAP);
});

test('what is not there is missing', () => {
  assert.deepEqual(open('no-such-file.png'), { missing: true });
  assert.deepEqual(open('real.png/inside-a-file.png'), { missing: true });
});

test('a base that is itself a link works, and answers with real paths', () => {
  const linked = path.join(t.root, 'base-link');
  const found = open('real.png', linked);
  assert.equal(found.file, inBase('real.png'));
  assert.deepEqual(drain(found), PICTURE);
  refused(open('hero.png', linked), 'type', 'hero.png through a linked base');
  refused(open('../assets-evil/x.png', linked), 'outside', 'the sibling of the real base');
});

test('a pipe named like a picture is refused without being opened (an open would wait for a writer)', { skip: !posix && 'no named pipes here' }, () => {
  const pipe = inBase('pipe.png');
  assert.equal(spawnSync('mkfifo', [pipe]).status, 0);
  const realOpen = fs.openSync;
  let opens = 0;
  fs.openSync = () => { opens += 1; throw new Error('the pipe was opened'); };
  let found;
  try { found = open('pipe.png'); } finally { fs.openSync = realOpen; }
  refused(found, 'not-a-file', 'a named pipe');
  assert.equal(opens, 0);
});

test('the file opened is the file at the path after opening: one swapped in during the open is refused and closed', () => {
  const victim = inBase('swap.png');
  fs.writeFileSync(victim, PICTURE);
  const realOpen = fs.openSync;
  let fd = null;
  fs.openSync = (...args) => {
    fd = realOpen(...args);
    fs.renameSync(victim, inBase('swapped-away.png'));
    fs.writeFileSync(victim, SECRET);
    return fd;
  };
  let found;
  try { found = open('swap.png'); } finally { fs.openSync = realOpen; }
  refused(found, 'changed', 'a file replaced during the open');
  assert.notEqual(fd, null, 'the open was reached');
  assert.throws(() => fs.fstatSync(fd), /EBADF/, 'the descriptor of a refused file is closed');
});

test('a link to the secret swapped in at the last step during the open is refused', { skip: !posix && 'links need rights here' }, () => {
  const victim = inBase('last-step.png');
  fs.writeFileSync(victim, PICTURE);
  const realOpen = fs.openSync;
  fs.openSync = (...args) => {
    fs.rmSync(victim);
    fs.symlinkSync(inBase('.env'), victim);
    return realOpen(...args);
  };
  let found;
  try { found = open('last-step.png'); } finally { fs.openSync = realOpen; }
  refused(found, 'changed', 'a picture replaced by a link to the secret');

  const other = inBase('becomes-a-folder.png');
  fs.writeFileSync(other, PICTURE);
  fs.openSync = (...args) => {
    fs.rmSync(other);
    fs.mkdirSync(other);
    return realOpen(...args);
  };
  try { found = open('becomes-a-folder.png'); } finally { fs.openSync = realOpen; }
  refused(found, 'changed', 'a picture replaced by a folder');
});

test('a folder on the path turned into a link during the open is refused', { skip: !posix && 'links need rights here' }, () => {
  fs.mkdirSync(inBase('moving'));
  fs.writeFileSync(inBase('moving', 'a.png'), PICTURE);
  fs.mkdirSync(path.join(t.root, 'outside', 'moving'));
  fs.writeFileSync(path.join(t.root, 'outside', 'moving', 'a.png'), SECRET);
  const realOpen = fs.openSync;
  fs.openSync = (...args) => {
    fs.renameSync(inBase('moving'), inBase('moved'));
    fs.symlinkSync(path.join(t.root, 'outside', 'moving'), inBase('moving'), 'dir');
    return realOpen(...args);
  };
  let found;
  try { found = open('moving/a.png'); } finally { fs.openSync = realOpen; }
  refused(found, 'changed', 'a folder swapped for a link to outside');
});

// --- the reader that uses it: the server of `motion.mjs serve` ---------------------------------------
// A lock tree with one piece, one picture, and the secret three ways: by its own name, behind a
// link named like a picture, and outside the tree behind another link.
// What a browser plays or shows that the server hands out beside pages, pictures and fonts.
const MEDIA = { '.vtt': 'text/vtt; charset=utf-8', '.srt': 'text/plain; charset=utf-8', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.ogv': 'video/ogg',
  '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.aac': 'audio/aac', '.flac': 'audio/flac', '.ico': 'image/x-icon' };
const BIG = 8 * 1024 * 1024;
function tree() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(t.root, 'served-')));
  const at = (...p) => path.join(dir, 'tree', ...p);
  for (const d of ['motion/piece', 'motion/deck', 'motion/linked', 'motion/trap', 'motion/away', 'assets/x.png', '.vscode', '.motion/piece/stills', '.motion/linked', 'assets/.motion/piece/stills']) fs.mkdirSync(at(d), { recursive: true });
  fs.mkdirSync(path.join(dir, 'beside', 'takes'), { recursive: true });
  const lock = at('design-lock.json');
  fs.copyFileSync(path.join(ENGINE, 'fixtures', 'motion', 'design-lock.json'), lock);
  fs.writeFileSync(at('motion', 'piece', 'index.html'), '<!doctype html><title>piece</title>');
  for (const deck of ['deck', 'linked']) {
    fs.writeFileSync(at('motion', deck, 'index.html'), '<!doctype html><title>deck</title>');
    fs.writeFileSync(at('motion', deck, 'piece.js'), "import { deck } from '../../kit/deck.js';\n");
  }
  fs.writeFileSync(at('assets', 'real.png'), PICTURE);
  for (const ext of Object.keys(MEDIA)) fs.writeFileSync(at('assets', `clip${ext}`), PICTURE);
  fs.writeFileSync(at('assets', 'notes.md'), SECRET);
  fs.writeFileSync(at('big.mp4'), Buffer.alloc(BIG, 7));
  fs.writeFileSync(at('.motion', 'piece', 'stills', 'frame.png'), PICTURE);
  fs.writeFileSync(at('.env'), SECRET);
  // the one dot folder that is served is .motion at the top: not one further down, and not a dot name inside it
  fs.writeFileSync(at('assets', '.motion', 'piece', 'stills', 'frame.png'), PICTURE);
  fs.writeFileSync(at('.motion', '.hidden.json'), SECRET);
  fs.writeFileSync(at('.motion', 'piece', 'stills', '.frame.png'), PICTURE);
  fs.writeFileSync(at('.secrets.json'), SECRET);
  fs.writeFileSync(at('.vscode', 'settings.json'), SECRET);
  fs.writeFileSync(at('.vscode', 'index.html'), SECRET);
  fs.writeFileSync(path.join(dir, 'beside', 'secret.png'), SECRET);
  fs.symlinkSync(at('.env'), at('assets', 'hero.png'));
  fs.symlinkSync(at('.secrets.json'), at('assets', 'alias.json'));
  // two folders whose index page is a link: to the secret, and to a page beside the tree
  fs.writeFileSync(path.join(dir, 'beside', 'page.html'), SECRET);
  fs.symlinkSync(at('.env'), at('motion', 'trap', 'index.html'));
  fs.symlinkSync(path.join(dir, 'beside', 'page.html'), at('motion', 'away', 'index.html'));
  fs.symlinkSync(path.join(dir, 'beside', 'secret.png'), at('assets', 'out.png'));
  fs.symlinkSync(path.join(dir, 'beside', 'no-such-file.png'), at('assets', 'dangle.png'));
  // the takes of one deck are a link to a folder beside the tree
  fs.symlinkSync(path.join(dir, 'beside', 'takes'), at('.motion', 'linked', 'takes'), 'dir');
  return { dir: path.join(dir, 'tree'), beside: path.join(dir, 'beside'), lock };
}
// How many descriptors a process holds on a file with this name; null where that cannot be asked.
function heldOpen(pid, name) {
  if (fs.existsSync(`/proc/${pid}/fd`)) {
    return fs.readdirSync(`/proc/${pid}/fd`).filter((n) => { try { return fs.readlinkSync(`/proc/${pid}/fd/${n}`).endsWith(name); } catch { return false; } }).length;
  }
  const r = spawnSync('lsof', ['-p', String(pid)], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.split('\n').filter((l) => l.trimEnd().endsWith(name)).length : null;
}
// Starts a server, hands `fn` a getter (and what else a test needs of the server), stops it.
async function served(command, args, cwd, fn) {
  const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stderr.on('data', (d) => { out += d; });
  try {
    const origin = await new Promise((ok, no) => {
      child.stdout.on('data', (d) => { out += d; const m = /(http:\/\/127\.0\.0\.1:\d+)\//.exec(out); if (m) ok(m[1]); });
      child.on('exit', (code) => no(new Error(`the server stopped (exit ${code}): ${out}`)));
      setTimeout(() => no(new Error(`the server never said where it is: ${out}`)), 30000);
    });
    const u = new URL(origin);
    const get = (p, headers = {}, method = 'GET', body = undefined) => new Promise((ok, no) => {
      http.request({ host: u.hostname, port: u.port, path: p, method, headers: { host: u.host, ...headers } }, (res) => {
        const chunks = [];
        res.on('data', (d) => chunks.push(d));
        res.on('end', () => ok({ status: res.statusCode, type: res.headers['content-type'] ?? null, headers: res.headers, body: Buffer.concat(chunks) }));
      }).on('error', no).end(body);
    });
    // asks for a file and hangs up as soon as the answer's headers are in
    const drop = (p) => new Promise((ok) => {
      http.request({ host: u.hostname, port: u.port, path: p, headers: { host: u.host } }, (res) => { res.destroy(); ok(res.statusCode); }).on('error', () => ok(null)).end();
    });
    await fn(get, { drop, pid: child.pid, log: () => out });
  } finally {
    child.kill('SIGINT');
  }
}
// What an answer with no body carries, whatever it answers.
const PLAIN_HEADERS = ['cache-control', 'date', 'connection', 'keep-alive', 'transfer-encoding', 'content-length'];
const holds = ({ dir, beside }) => async (get, { drop, pid, log }) => {
  const ok = await get('/assets/real.png');
  assert.equal(ok.status, 200);
  assert.equal(ok.type, 'image/png');
  assert.deepEqual(ok.body, PICTURE);
  const part = await get('/assets/real.png', { range: 'bytes=2-5' });
  assert.equal(part.status, 206);
  assert.deepEqual(part.body, PICTURE.subarray(2, 6));
  assert.equal(part.headers['content-range'], `bytes 2-5/${PICTURE.length}`);
  const head = await get('/assets/real.png', {}, 'HEAD');
  assert.deepEqual([head.status, head.headers['content-length'], head.body.length], [200, String(PICTURE.length), 0]);
  assert.equal((await get('/assets/real.png', { range: 'bytes=900-' })).status, 416);
  const page = await get('/motion/piece/');
  assert.deepEqual([page.status, page.type], [200, 'text/html; charset=utf-8'], 'a folder answers with its index.html');
  assert.equal((await get('/motion/piece')).status, 308);
  assert.equal((await get('/kit/stage.js')).status, 200, 'the kit is served from its own base');
  assert.equal((await get('/design-lock.json')).status, 200);
  assert.equal((await get('/assets/none.png')).status, 404);
  assert.equal((await get('/assets/x.png')).status, 308, 'a folder named like a picture is a folder');
  assert.equal((await get('/assets/x.png/')).status, 404);
  // Every refusal is the answer a missing file gets: a caller cannot tell "there and refused" from
  // "not there", inside the tree or behind a link that leaves it. Why is on the server's terminal.
  for (const [p, what, why] of [['/.env', 'the secret by its own name', 'type'], ['/assets/hero.png', 'a link named like a picture', 'type'],
    ['/assets/out.png', 'a link to a file that exists outside the tree', 'outside'], ['/assets/dangle.png', 'a link to a file that does not exist outside the tree', null],
    ['/..%2fbeside/secret.png', 'a path that leaves the tree', 'outside'], ['/assets/notes.md', 'a type the server does not list', 'type'],
    ['/.secrets.json', 'a listed type in a file whose name starts with a dot', 'hidden'], ['/.vscode/settings.json', 'a listed type in a folder whose name starts with a dot', 'hidden'],
    ['/.vscode/', 'the index page of such a folder', 'hidden'], ['/.vscode', 'such a folder, asked for without its slash', 'hidden'],
    ['/assets/alias.json', 'a link with a plain name to a file whose name starts with a dot', 'hidden'],
    ['/assets/.motion/piece/stills/frame.png', 'a folder named like the stills folder, further down', 'hidden'], ['/.motion/.hidden.json', 'a dot name inside the stills folder', 'hidden'],
    ['/.motion/piece/stills/.frame.png', 'a dot name deep inside the stills folder', 'hidden'],
    ['/motion/trap/', 'a folder whose index page is a link to the secret', null], ['/motion/away/', 'a folder whose index page is a link out of the tree', null]]) {
    const r = await get(p);
    assert.equal(r.status, 404, `${what} (${p}) answered ${r.status}`);
    assert.equal(r.body.length, 0, `${what}: the answer has a body`);
    clean(r.headers, `${what}, headers`);
    // nothing in the answer but what every answer of this server carries: no header says why
    assert.deepEqual(Object.keys(r.headers).filter((h) => !PLAIN_HEADERS.includes(h)), [], `${what}: the answer carries a header of its own`);
    assert.equal(r.headers['cache-control'], 'no-store', what);
    if (!why) continue;
    const line = `refused (${why}) ${JSON.stringify(decodeURIComponent(p))}`;
    for (let i = 0; i < 40 && !log().includes(line); i++) await new Promise((ok) => setTimeout(ok, 50));
    assert.ok(log().includes(line), `${what}: the server's terminal does not say "${line}"`);
  }
  clean(Buffer.from(log()), 'the server\'s terminal');
  // A request that names another host is not answered: a page elsewhere cannot have a browser read this server by a name of its own.
  for (const p of ['/assets/real.png', '/kit/stage.js', '/']) {
    const other = await get(p, { host: 'evil.example' });
    assert.equal(other.status, 421, `${p} with another Host answered ${other.status}`);
    clean(other.body, `${p} with another Host`);
  }
  const still = await get('/.motion/piece/stills/frame.png');
  assert.deepEqual([still.status, still.type], [200, 'image/png'], 'the stills folder is the one dot folder that is served: the server\'s own');
  // captions and the media a browser plays
  for (const [ext, type] of Object.entries(MEDIA)) {
    const r = await get(`/assets/clip${ext}`);
    assert.deepEqual([r.status, r.type], [200, type], `clip${ext}`);
  }

  // A take is written under the tree and nowhere else.
  const stamp = '20260101-000000';
  const away = await get(`/__take/linked/${stamp}/take.json`, {}, 'POST', '{"take":1}');
  assert.equal(away.status, 403, 'a takes folder that is a link out of the tree is not written through');
  assert.deepEqual(fs.readdirSync(path.join(beside, 'takes')), [], 'nothing was written beside the tree, not even a folder');
  const kept = await get(`/__take/deck/${stamp}/take.json`, {}, 'POST', '{"take":1}');
  assert.equal(kept.status, 201, kept.body.toString());
  assert.equal(fs.readFileSync(path.join(dir, '.motion', 'deck', 'takes', stamp, 'take.json'), 'utf8'), '{"take":1}');
  fs.rmSync(path.join(dir, '.motion', 'deck', 'takes', stamp, 'take.json'));
  fs.symlinkSync(path.join(beside, 'take-by-link.json'), path.join(dir, '.motion', 'deck', 'takes', stamp, 'take.json'));
  const through = await get(`/__take/deck/${stamp}/take.json`, {}, 'POST', '{"take":2}');
  assert.equal(through.status, 403, 'a take file that is a link out of the tree is not written through');
  assert.equal(fs.existsSync(path.join(beside, 'take-by-link.json')), false);

  // Where the open files of a process can be listed at all (they can on the two systems CI runs), these two are checked.
  if (heldOpen(pid, 'big.mp4') === null) {
    assert.ok(!['linux', 'darwin'].includes(process.platform), 'the open files of the server could not be listed on a system where they can be');
    return;
  }
  // A file refused for its dot name was opened to learn its real place: it is closed again.
  for (let i = 0; i < 6; i++) assert.equal((await get('/.secrets.json')).status, 404);
  assert.equal(heldOpen(pid, '.secrets.json'), 0, 'a refused file is still open in the server');
  // A reader that hangs up does not leave the file open in the server.
  for (let i = 0; i < 6; i++) assert.equal(await drop('/big.mp4'), 200);
  let held = -1;
  for (let i = 0; i < 50 && held !== 0; i++) { await new Promise((ok) => setTimeout(ok, 100)); held = heldOpen(pid, 'big.mp4'); }
  assert.equal(held, 0, `${held} descriptor(s) on the file are still open after six readers hung up`);
};

test('motion.mjs serve: a picture, a range, a folder and the kit are served; the secret is not, by any of its names; a take stays in the tree', async () => {
  const made = tree();
  await served(process.execPath, [MOTION, 'serve', '--lock', made.lock, '--port', '0'], ENGINE, holds(made));
});

test('a packed deck carries the same server: its copy starts with no engine beside it and refuses the same three', async () => {
  const dir = fs.mkdtempSync(path.join(t.root, 'packed-'));
  fs.cpSync(path.join(ENGINE, 'fixtures', 'motion'), dir, { recursive: true });
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const packed = spawnSync(process.execPath, [MOTION, 'export', '--lock', path.join(dir, 'design-lock.json'), '--id', 'golden-deck', '--pack'], { encoding: 'utf8', env });
  assert.equal(packed.status, 0, packed.stdout + packed.stderr);
  const portable = path.join(dir, '.motion', 'golden-deck', 'portable');
  fs.writeFileSync(path.join(portable, '.env'), SECRET);
  fs.symlinkSync(path.join(portable, '.env'), path.join(portable, 'assets', 'hero.png'));
  // the kit arrives with the deck: it is held to the same rules as the deck's own folder
  fs.writeFileSync(path.join(dir, 'beside.js'), SECRET);
  fs.writeFileSync(path.join(portable, 'kit', 'notes.md'), SECRET);
  fs.symlinkSync(path.join(dir, 'beside.js'), path.join(portable, 'kit', 'out.js'));
  fs.symlinkSync(path.join(portable, '.env'), path.join(portable, 'kit', 'alias.js'));
  fs.mkdirSync(path.join(portable, 'kit', 'sub'));
  fs.writeFileSync(path.join(portable, 'kit', '.hidden.js'), SECRET);
  fs.mkdirSync(path.join(portable, 'kit', '.cache'));
  fs.writeFileSync(path.join(portable, 'kit', '.cache', 'plain.js'), SECRET);
  fs.symlinkSync(path.join(dir, 'beside.js'), path.join(portable, 'kit', 'sub', 'index.html'));
  await served(process.execPath, ['serve.mjs', '--port', '0'], portable, async (get) => {
    assert.equal((await get('/motion/golden-deck/')).status, 200);
    assert.equal((await get('/kit/stage.js')).status, 200);
    assert.equal((await get('/assets/tokens.css')).status, 200);
    for (const p of ['/.env', '/assets/hero.png', '/kit/notes.md', '/kit/out.js', '/kit/alias.js', '/kit/sub/', '/kit/.hidden.js', '/kit/.cache/plain.js']) {
      const r = await get(p);
      assert.equal(r.status, 404, `${p} answered ${r.status}`);
      clean(r.body, p);
    }
    assert.equal((await get('/kit/stage.js', { host: 'evil.example' })).status, 421, 'another Host is not answered');
    assert.equal((await get('/assets/clip.vtt')).status, 404, 'a file that is not there, in the packed copy too');
  });
});
