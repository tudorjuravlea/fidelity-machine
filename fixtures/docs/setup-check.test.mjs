// What setup-check says, held to what the other scripts need and to what they tell the reader.
//   node --test "fixtures/docs/*.test.mjs"
// A script that answers a missing tool with "run setup-check" makes a promise for it: that
// setup-check looks at that tool. And a tool only some work needs must not turn a machine that
// renders, lints and diffs into one that is "not ready". So: a core dependency missing is exit 2,
// an optional one missing is reported with what stops and how to add it, and the exit stays 0.
//
// How a tool is hidden. A package: a copy of scripts/ and package.json in a temp folder whose
// node_modules links every package but that one, the state after a partial install. An executable:
// a PATH that holds only a folder made here, with stand-ins in it or nothing. Nothing is installed.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ENGINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CORE = ['pixelmatch', 'pngjs', 'playwright'];
const BUNDLING = ['esbuild', 'react', 'react-dom'];
const FILM = ['ffmpeg', 'ffprobe'];

const temps = [];
const temp = (label) => { const d = mkdtempSync(path.join(tmpdir(), `setup-check-${label}-`)); temps.push(d); return d; };
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

// Where Node would find a package from the engine: its own node_modules, or one a workspace hoisted to.
function installed(name) {
  for (let dir = ENGINE; ; dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, 'node_modules', name))) return path.join(dir, 'node_modules', name);
    if (path.dirname(dir) === dir) throw new Error(`${name} is not installed: run npm ci`);
  }
}
function engineWithout(...hidden) {
  const dir = temp('engine');
  cpSync(path.join(ENGINE, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  cpSync(path.join(ENGINE, 'package.json'), path.join(dir, 'package.json'));
  mkdirSync(path.join(dir, 'node_modules'));
  for (const name of [...CORE, ...BUNDLING]) if (!hidden.includes(name)) symlinkSync(installed(name), path.join(dir, 'node_modules', name), 'dir');
  return dir;
}
function pathWith(...executables) {
  const dir = temp('path');
  for (const name of executables) writeFileSync(path.join(dir, process.platform === 'win32' ? `${name}.exe` : name), '');
  return dir;
}
function run(engine, script, args, { onPath = FILM, env = {} } = {}) {
  const all = { ...process.env, PATH: pathWith(...onPath), ...env };
  for (const k of ['NODE_TEST_CONTEXT', 'FFMPEG', 'FFPROBE']) if (!(k in env)) delete all[k];
  const r = spawnSync(process.execPath, [path.join(engine, 'scripts', script), ...args], { encoding: 'utf8', env: all, timeout: 120000 });
  return { status: r.status, out: r.stdout + r.stderr };
}
const line = (out, tool) => out.split('\n').find((l) => new RegExp(`\\]\\s+${tool}(?![\\w-])`).test(l)) ?? '';
const verdict = (out) => out.split('\n').filter((l) => /^(READY|NOT READY)/.test(l)).join('\n');

test('everything there: READY, exit 0, and every optional tool has its own [ok] line', () => {
  const r = run(engineWithout(), 'setup-check.mjs', []);
  assert.equal(r.status, 0, r.out);
  for (const tool of [...CORE, ...BUNDLING, ...FILM]) assert.match(line(r.out, tool), /\[ok\]/, `${tool}: ${r.out}`);
  assert.equal(verdict(r.out), 'READY — all checks passed (exit 0).');
  assert.doesNotMatch(r.out, /\[absent\]|\[MISSING\]/);
});

test('the bundler hidden: ui-sdk update stops and points here, and setup-check reports it without failing set-up', () => {
  const engine = engineWithout('esbuild');
  // The stage is real: the script that needs the bundler cannot find it, and sends the reader here.
  const packages = temp('packages');
  for (const [pkg, file] of [['web', 'browser/web.js'], ['core', 'dist/testing.js']]) {
    mkdirSync(path.dirname(path.join(packages, pkg, 'package', file)), { recursive: true });
    writeFileSync(path.join(packages, pkg, 'package', 'package.json'), JSON.stringify({ name: `@ui-sdk/${pkg}`, version: '9.9.9' }));
    writeFileSync(path.join(packages, pkg, 'package', file), 'export const a = 1;\n');
  }
  writeFileSync(path.join(packages, 'web', 'package', 'LICENSE'), 'fixture\n');
  const update = run(engine, 'ui-sdk.mjs', ['update', '--from', packages, '--runtime', temp('runtime')]);
  assert.equal(update.status, 2, update.out);
  assert.match(update.out, /esbuild is missing: run scripts\/setup-check\.mjs/);

  const r = run(engine, 'setup-check.mjs', []);
  assert.equal(r.status, 0, `a missing optional tool failed set-up: ${r.out}`);
  const said = line(r.out, 'esbuild');
  assert.match(said, /\[absent\]/, r.out);
  assert.match(said, /build-component-fixture\.mjs/, 'the line does not say what stops');
  assert.match(said, /ui-sdk\.mjs update/, 'the line does not say what stops');
  assert.match(said, /npm i esbuild/, 'the line does not say how to add it');
  for (const tool of [...CORE, 'react', 'react-dom', ...FILM]) assert.match(line(r.out, tool), /\[ok\]/, tool);
  assert.match(verdict(r.out), /^READY \(exit 0\)/);
  assert.match(verdict(r.out), /render, lint, diff/, 'the verdict does not say what is ready');
  assert.match(verdict(r.out), /not available: esbuild\b/);
  assert.doesNotMatch(r.out, /\[MISSING\]|NOT READY/, 'an optional tool is reported as a failed set-up');
});

test('each optional package hidden in turn is reported by its own name, with what stops and how to add it', () => {
  for (const hidden of BUNDLING) {
    const r = run(engineWithout(hidden), 'setup-check.mjs', []);
    assert.equal(r.status, 0, `${hidden}: ${r.out}`);
    assert.match(line(r.out, hidden), new RegExp(`\\[absent\\].*Without it: \\S.*To add: .*npm i .*\\b${hidden}( |$)`), `${hidden}: ${r.out}`);
    for (const other of BUNDLING.filter((b) => b !== hidden)) assert.match(line(r.out, other), /\[ok\]/, `${other} with ${hidden} hidden`);
    assert.ok(verdict(r.out).includes(`not available: ${hidden} (`), verdict(r.out));
  }
});

test('the encoder hidden: film export stops, and setup-check reports it without failing set-up', () => {
  const lock = path.join(ENGINE, 'fixtures', 'motion', 'design-lock.json');
  const exported = run(ENGINE, 'motion.mjs', ['export', '--lock', lock, '--id', 'golden-film'], { onPath: [] });
  assert.equal(exported.status, 2, exported.out);
  assert.match(exported.out, /ffmpeg not found/);

  const r = run(engineWithout(), 'setup-check.mjs', [], { onPath: [] });
  assert.equal(r.status, 0, `a missing optional tool failed set-up: ${r.out}`);
  assert.match(line(r.out, 'ffmpeg'), /\[absent\].*motion\.mjs export.*activity\.mjs/, r.out);
  assert.match(line(r.out, 'ffmpeg'), /check and stills/, 'the line does not say what still works');
  assert.match(line(r.out, 'ffprobe'), /\[absent\].*activity\.mjs/, r.out);
  assert.match(verdict(r.out), /^READY \(exit 0\).*not available: ffmpeg, ffprobe\b/);
  assert.doesNotMatch(r.out, /\[MISSING\]|NOT READY/);

  const onlyEncoder = run(engineWithout(), 'setup-check.mjs', [], { onPath: ['ffmpeg'] });
  assert.match(line(onlyEncoder.out, 'ffmpeg'), /\[ok\]/);
  assert.match(verdict(onlyEncoder.out), /not available: ffprobe\b/);
});

test('FFMPEG names the encoder when it is not on PATH, and a name that leads nowhere is said', () => {
  const elsewhere = path.join(pathWith('ffmpeg'), process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  const named = run(engineWithout(), 'setup-check.mjs', [], { onPath: ['ffprobe'], env: { FFMPEG: elsewhere } });
  assert.ok(line(named.out, 'ffmpeg').includes(`[ok]`) && line(named.out, 'ffmpeg').includes(elsewhere), named.out);
  const wrong = run(engineWithout(), 'setup-check.mjs', [], { env: { FFMPEG: path.join(elsewhere, 'nowhere') } });
  assert.equal(wrong.status, 0, wrong.out);
  assert.match(line(wrong.out, 'ffmpeg'), /\[absent\].*FFMPEG is set to/, wrong.out);
});

// motion.mjs, which exports a film, takes FFMPEG as the path of a file whenever it is set: a command
// name in it, or nothing, is not looked up on PATH. setup-check follows it. activity.mjs hands the
// same variable to the system as a command, so with a name that is on PATH only the export stops,
// and the line says so.
test('FFMPEG is read as motion.mjs reads it: a command name or an empty value is not the path of a file', () => {
  const lock = path.join(ENGINE, 'fixtures', 'motion', 'design-lock.json');
  for (const value of ['ffmpeg', '']) {
    const set = { env: { FFMPEG: value } }; // ffmpeg and ffprobe are both on PATH
    // The stage is real: the export refuses the value.
    const exported = run(ENGINE, 'motion.mjs', ['export', '--lock', lock, '--id', 'golden-film'], set);
    assert.equal(exported.status, 2, exported.out);
    assert.ok(exported.out.includes(`FFMPEG is set to "${value}", which does not exist`), exported.out);

    const r = run(engineWithout(), 'setup-check.mjs', [], set);
    assert.equal(r.status, 0, r.out);
    const said = line(r.out, 'ffmpeg');
    assert.ok(said.includes(`[absent]  ffmpeg — FFMPEG is set to "${value}", which does not exist`), r.out);
    assert.match(said, /Without it: motion\.mjs export exits 2/, said);
    assert.match(said, /activity\.mjs .*runs/, said);
    assert.doesNotMatch(said, /activity\.mjs exit 2/, 'the line says activity.mjs stops, and it runs');
    assert.match(said, /To add: set FFMPEG to .*ffmpeg.*or unset it/, said);
    assert.match(verdict(r.out), /not available: ffmpeg\b/);
  }
  // A name the system would not find either: both scripts stop.
  const lost = run(engineWithout(), 'setup-check.mjs', [], { env: { FFMPEG: 'my-encoder' } });
  assert.match(line(lost.out, 'ffmpeg'), /\[absent\].*Without it: motion\.mjs export and activity\.mjs exit 2/, lost.out);
  // What "activity.mjs runs" rests on: it falls back to the name, and lets the system look it up.
  assert.match(readFileSync(path.join(ENGINE, 'scripts', 'activity.mjs'), 'utf8'), /const exe = \(name, env\) => process\.env\[env\] \|\| name;/, 'activity.mjs no longer takes FFMPEG as a command: the ffmpeg line of setup-check says it does');
});

// activity.mjs, the one script that uses the probe, hands FFPROBE to the system as a command: a path,
// or a name the system looks up on PATH. setup-check reads the variable the same way.
test('FFPROBE is read as activity.mjs reads it: a path, or a command name looked up on PATH', () => {
  const exe = (name) => (process.platform === 'win32' ? `${name}.exe` : name);
  const elsewhere = path.join(pathWith('ffprobe'), exe('ffprobe'));
  const byPath = run(engineWithout(), 'setup-check.mjs', [], { onPath: ['ffmpeg'], env: { FFPROBE: elsewhere } });
  assert.ok(line(byPath.out, 'ffprobe').includes('[ok]') && line(byPath.out, 'ffprobe').includes(elsewhere), byPath.out);
  const nowhere = run(engineWithout(), 'setup-check.mjs', [], { env: { FFPROBE: path.join(elsewhere, 'nowhere') } });
  assert.match(line(nowhere.out, 'ffprobe'), /\[absent\].*FFPROBE is set to .*which does not exist/, nowhere.out);

  const byName = run(engineWithout(), 'setup-check.mjs', [], { onPath: ['ffmpeg', 'my-probe'], env: { FFPROBE: 'my-probe' } });
  assert.match(line(byName.out, 'ffprobe'), /\[ok\].*my-probe/, byName.out);
  assert.equal(verdict(byName.out), 'READY — all checks passed (exit 0).');
  // The stage is real: with a command name that is not on PATH, the script that needs the probe stops.
  const lost = { onPath: ['ffmpeg', 'ffprobe'], env: { FFPROBE: 'my-probe' } };
  const analysed = run(ENGINE, 'activity.mjs', [path.join(ENGINE, 'package.json')], lost);
  assert.equal(analysed.status, 2, analysed.out);
  assert.match(analysed.out, /ffprobe is not on PATH/);
  const r = run(engineWithout(), 'setup-check.mjs', [], lost);
  assert.equal(r.status, 0, r.out);
  assert.match(line(r.out, 'ffprobe'), /\[absent\].*FFPROBE is set to "my-probe", which is not on PATH/, r.out);
});

// A warning (here: a Chromium build other than the one a lock was calibrated on) is not a failure,
// and it is not "all checks passed" either.
test('a warning is said in the verdict', () => {
  const r = run(engineWithout(), 'setup-check.mjs', ['--expect-build', 'chromium-1']);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /\[warn\]/);
  assert.equal(verdict(r.out), 'READY (exit 0) — 1 warning(s) above.');
});

test('a core package hidden is still NOT READY and exit 2, whatever the optional tools say', () => {
  for (const hidden of [['pngjs'], ['pngjs', 'esbuild']]) {
    const r = run(engineWithout(...hidden), 'setup-check.mjs', []);
    assert.equal(r.status, 2, r.out);
    assert.match(line(r.out, 'pngjs'), /\[MISSING\]/);
    assert.match(verdict(r.out), /^NOT READY \(exit 2/);
    assert.doesNotMatch(r.out, /^READY/m);
    // The optional tools are still reported: what is missing for the rest is worth knowing in the same run.
    assert.match(line(r.out, 'esbuild'), hidden.includes('esbuild') ? /\[absent\]/ : /\[ok\]/, r.out);
    assert.match(line(r.out, 'ffmpeg'), /\[ok\]/, r.out);
  }
});

// ---------------------------------------------------------------- "run setup-check"

// What a message can send the reader to setup-check about, and the tool setup-check must then report on.
const ABOUT = [
  [/browser package|playwright/i, 'playwright'],
  [/chromium/i, 'chromium'],
  [/esbuild/i, 'esbuild'],
  [/ffmpeg/i, 'ffmpeg'],
];
// A message that reports what setup-check itself did (verify's pre-flight, the release check's
// fresh install) sends the reader to setup-check's own output, not to one tool.
const ITS_OWN_RESULT = /setup-check\.mjs (exits|(is )?not green|not present)/;

// The string a position on a line sits in: the message the reader gets, without the code around it.
// Null when the position is in no string that opens on its line (code, or a line of a longer text
// such as a script's own usage).
function messageAt(text, at) {
  for (let i = 0; i < text.length; i++) {
    if (!'\'"`'.includes(text[i])) continue;
    let end = i + 1;
    while (end < text.length && text[end] !== text[i]) end += text[end] === '\\' ? 2 : 1;
    if (at > i && at < end) return text.slice(i + 1, end);
    i = end;
  }
  return null;
}

// Every string in scripts/ that names setup-check.mjs is read, whatever the words around the name
// ("run", "see", "try", none). What this cannot see: a message that names a tool setup-check knows
// and is about another one.
test('every message that names setup-check is about something setup-check reports on', () => {
  const report = run(engineWithout(), 'setup-check.mjs', []).out;
  const wrong = [];
  const messages = new Set();
  for (const script of readdirSync(path.join(ENGINE, 'scripts')).filter((f) => f.endsWith('.mjs') && f !== 'setup-check.mjs').sort()) {
    // A message split over several string literals is read as one line.
    const source = readFileSync(path.join(ENGINE, 'scripts', script), 'utf8').replace(/['"`]\s*\+\s*\n\s*['"`]/g, '');
    for (const m of source.matchAll(/setup-check\.mjs/g)) {
      const start = source.lastIndexOf('\n', m.index) + 1;
      const text = source.slice(start, source.indexOf('\n', m.index));
      if (/^\s*(\/\/|\/?\*)/.test(text)) continue; // a comment describes the script; a message is what the reader gets
      const message = messageAt(text, m.index - start);
      // The file name alone is an argument, to run the script or to look for it.
      if (message === null || /^(scripts\/)?setup-check\.mjs$/.test(message) || ITS_OWN_RESULT.test(message)) continue;
      messages.add(`${script}: ${message}`);
      const about = ABOUT.filter(([words]) => words.test(message)).map(([, tool]) => tool);
      if (about.length === 0) wrong.push(`${script}: "${message.slice(0, 160)}" names nothing this test knows: say what is missing, and add it to ABOUT`);
      for (const tool of about) if (!/\[(ok|absent|MISSING)\]/.test(line(report, tool))) wrong.push(`${script} sends the reader to setup-check about ${tool}, and setup-check says nothing about ${tool}`);
    }
  }
  assert.deepEqual(wrong, []);
  assert.ok(messages.size >= 3, `only ${messages.size} such messages were found: the reader has gone blind`);
});
