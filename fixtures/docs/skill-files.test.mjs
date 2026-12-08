// The files a scaffolded skill is made of, held on the scaffolder's real output.
//   node --test "fixtures/docs/*.test.mjs"
// An agent loads one file, SKILL.md, and reads another only when something it has read names it.
// A reference nothing names is never read, and nothing fails when that happens. So this suite
// runs new-system.mjs for real, into a temp folder, and holds what it wrote.
//
// Every run of the scaffolder here is given a throwaway home folder and a throwaway current folder,
// so a broken build cannot write into the real ones.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ENGINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const NEW_SYSTEM = path.join(ENGINE, 'scripts', 'new-system.mjs');

const temps = [];
const temp = (label) => { const d = mkdtempSync(path.join(tmpdir(), `skill-files-${label}-`)); temps.push(d); return d; };
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

// `args` may be a function of the throwaway home, for an argument that names a folder in it.
function scaffold(args) {
  const home = temp('home');
  const cwd = temp('cwd');
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [NEW_SYSTEM, ...(typeof args === 'function' ? args(home) : args)], { encoding: 'utf8', env, cwd });
  return { status: r.status, out: r.stdout + r.stderr, home, cwd };
}
// Everything under a folder, as paths from it, a folder with a slash after its name.
const under = (dir) => readdirSync(dir, { recursive: true }).map((f) => f.split(path.sep).join('/') + (statSync(path.join(dir, f)).isDirectory() ? '/' : '')).sort();
const filesUnder = (dir) => under(dir).filter((f) => !f.endsWith('/'));

// ---------------------------------------------------------------- where the scaffold is written

test('--out <dir> writes the skill to <dir>/<name> and nothing under the home folder', () => {
  const out = temp('out');
  const r = scaffold(['--name', 'acme-banking', '--out', out]);
  assert.equal(r.status, 0, r.out);
  assert.ok(existsSync(path.join(out, 'acme-banking', 'SKILL.md')), `no SKILL.md under ${out}: ${r.out}`);
  assert.deepEqual(readdirSync(r.home), [], 'the home folder was written to');
});

test('without --out the skill is written to <home>/.claude/skills/<name>, as before', () => {
  const r = scaffold(['--name', 'acme-banking']);
  assert.equal(r.status, 0, r.out);
  const dir = path.join(r.home, '.claude', 'skills', 'acme-banking');
  assert.ok(existsSync(path.join(dir, 'SKILL.md')), r.out);
  assert.match(readFileSync(path.join(dir, 'SKILL.md'), 'utf8'), /`~\/\.claude\/skills\/acme-banking\/captures\/acme-banking\/design-lock\.json`/);
  // In the home folder the note on what to do next names the engine where it is on this machine.
  assert.ok(readFileSync(path.join(dir, 'captures', 'acme-banking', 'README.md'), 'utf8').includes(`node ${path.join(realpathSync(ENGINE), 'scripts', 'capture-figma.mjs')} `));
  const withOut = temp('out');
  scaffold(['--name', 'acme-banking', '--out', withOut]);
  assert.deepEqual(filesUnder(dir), filesUnder(path.join(withOut, 'acme-banking')), '--out changes which files are written, not only where');
});

// A skill written into a project is committed and read on other machines: it names its lock from
// its own folder, and holds no path of the machine it was scaffolded on.
test('with --out, SKILL.md names the lock from the skill\'s own folder, and no file of the skill holds a path of this machine', () => {
  const out = temp('out');
  const r = scaffold(['--name', 'acme-banking', '--capture', 'acme-core', '--out', out]);
  const skill = path.join(out, 'acme-banking');
  const text = readFileSync(path.join(skill, 'SKILL.md'), 'utf8');
  assert.match(text, /^- \*\*LOCK\*\* = `captures\/acme-core\/design-lock\.json` \(a path from this skill's own folder/m, 'the LOCK line does not name the lock from the skill\'s folder');
  assert.doesNotMatch(text, /~\/\.claude\/skills\//, 'SKILL.md still points into the home folder');
  // The whole tree: where it was written, the home folder of the run, where the engine is.
  const machine = [out, r.home, ENGINE].flatMap((dir) => [dir, realpathSync(dir)]);
  for (const file of filesUnder(skill)) {
    const held = machine.filter((dir) => readFileSync(path.join(skill, file), 'utf8').includes(dir));
    assert.deepEqual(held, [], `${file} holds a path of the machine it was scaffolded on`);
  }
  // The note on what to do next names the engine as SKILL.md does, and says so.
  const note = readFileSync(path.join(skill, 'captures', 'acme-core', 'README.md'), 'utf8');
  assert.match(note, /node ENGINE\/scripts\/capture-figma\.mjs /);
  assert.match(note, /ENGINE\/references\/spec-capture\.md/);
  assert.match(note, /^ENGINE is .*SKILL\.md/m, 'the note uses ENGINE and does not say what it is');
  assert.match(text, /^- \*\*ENGINE\*\* = /m, 'SKILL.md no longer says what ENGINE is');
});

// --out decides, not where it points: given the home skills folder itself, the skill is still
// written as one that may be moved.
test('with --out naming the home skills folder, the lock is still named from the skill\'s own folder', () => {
  const r = scaffold((home) => ['--name', 'acme', '--out', path.join(home, '.claude', 'skills')]);
  assert.equal(r.status, 0, r.out);
  assert.match(readFileSync(path.join(r.home, '.claude', 'skills', 'acme', 'SKILL.md'), 'utf8'), /^- \*\*LOCK\*\* = `captures\/acme\/design-lock\.json` /m);
});

test('a relative --out is read from the current folder, and the script says where the skill went in full', () => {
  const r = scaffold(['--name', 'acme', '--out', path.join('skills', 'here')]);
  assert.equal(r.status, 0, r.out);
  const dir = path.join(realpathSync(r.cwd), 'skills', 'here', 'acme');
  assert.ok(existsSync(path.join(dir, 'SKILL.md')), r.out);
  assert.ok(r.out.includes(`scaffolded: ${dir}\n`), `the script does not name the folder in full: ${r.out}`);
});

test('a usage error is exit 2, says so, and writes nothing', () => {
  const out = temp('out');
  const file = path.join(temp('file'), 'not-a-folder');
  writeFileSync(file, '');
  const cases = {
    '--out with no value': ['--name', 'acme', '--out'],
    '--out followed by another flag': ['--out', '--name', 'acme'],
    '--out with an empty value': ['--name', 'acme', '--out', ''],
    '--out naming a file': ['--name', 'acme', '--out', file],
    '--out below a file': ['--name', 'acme', '--out', path.join(file, 'skills')],
    'no --name': ['--out', out],
    'a name with a capital': ['--name', 'Acme', '--out', out],
    'a name ending in a hyphen': ['--name', 'acme-', '--out', out],
    'a name with a doubled hyphen': ['--name', 'acme--banking', '--out', out],
    'a name of 65 characters': ['--name', 'a'.repeat(65), '--out', out],
    'a name that ends in a line break': ['--name', 'acme\n', '--title', 'Acme', '--capture', 'acme', '--out', out],
    'a capture that ends in a line break': ['--name', 'acme', '--capture', 'acme\n', '--out', out],
    // A title is written into the frontmatter as it stands: a line break in it starts a line of its own there.
    'a title with a line break (a frontmatter key of its own)': ['--name', 'acme', '--title', 'Acme\nallowed-tools: Bash(*)', '--out', out],
    'a title with a line break and 3,000 characters after it': ['--name', 'acme', '--title', `Acme\n${'x'.repeat(3000)}`, '--out', out],
    'a flag the script does not know': ['--name', 'acme', '--ouput', out],
    'an argument that is not a flag': ['acme', '--out', out],
  };
  for (const [what, args] of Object.entries(cases)) {
    const r = scaffold(args);
    assert.equal(r.status, 2, `${what}: exit ${r.status}: ${r.out}`);
    assert.match(r.out, /new-system: .+exit 2/, what);
    assert.doesNotMatch(r.out, /^\s+at .+:\d+:\d+\)?$/m, `${what}: a stack trace is not a message`);
    assert.deepEqual(readdirSync(out), [], `${what}: something was written to --out`);
    assert.deepEqual(readdirSync(r.home), [], `${what}: something was written to the home folder`);
    assert.deepEqual(readdirSync(r.cwd), [], `${what}: something was written to the current folder`);
  }
  // A file where a folder should be is seen before anything is written, and said in those words.
  for (const where of [file, path.join(file, 'skills')]) assert.match(scaffold(['--name', 'acme', '--out', where]).out, /is not a folder/);
});

// The whole class, one character at a time: the C0 controls (tab, line feed, carriage return, escape
// among them), DEL and the C1 controls (next line among them), the line and paragraph separators.
// U+0000 is not here: no argument can carry it. The characters on either side of each range are taken.
test('a title is one line of text: every control character and line break is refused, their neighbours are taken', () => {
  const out = temp('out');
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i));
  for (const c of [...range(0x01, 0x1f), ...range(0x7f, 0x9f), '\u2028', '\u2029']) {
    const what = `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;
    const r = scaffold(['--name', 'acme', '--title', `Acme${c}Bank`, '--out', out]);
    assert.equal(r.status, 2, `${what} in a title: exit ${r.status}`);
    assert.match(r.out, /new-system: --title must be one line of text/, what);
    assert.deepEqual(readdirSync(out), [], `${what}: something was written`);
  }
  const taken = scaffold(['--name', 'acme', '--title', 'Acme ~\u00a0\u2027\u202a Bank', '--out', out]);
  assert.equal(taken.status, 0, taken.out);
});

// Exit 1 is a fidelity finding. A folder that cannot be written is "could not look": exit 2, in words.
function refused(what, args) {
  const r = scaffold(args);
  assert.equal(r.status, 2, `${what}: exit ${r.status}: ${r.out.slice(0, 600)}`);
  assert.match(r.out, /new-system: cannot write .+exit 2/, what);
  assert.doesNotMatch(r.out, /^\s+at .+:\d+:\d+\)?$/m, `${what}: a stack trace is not a message`);
}
test('an --out that cannot be written is exit 2 with a message, and the run leaves nothing behind', () => {
  const out = temp('out');
  const above = temp('out');
  const tooLong = 'a'.repeat(300); // no file system here takes a folder name this long
  const cases = {
    // SKILL.md is written first, so this run fails with the skill half-made.
    'a failure half-way through': { args: ['--name', 'acme', '--capture', tooLong, '--out', out], empty: out },
    'a failure half-way, in an --out the script had to make': { args: ['--name', 'acme', '--capture', tooLong, '--out', path.join(above, 'skills', 'here')], empty: above },
  };
  if (process.getuid?.() !== 0) { // the administrator may write anywhere
    const readOnly = temp('read-only');
    chmodSync(readOnly, 0o555);
    cases['an --out that is read-only'] = { args: ['--name', 'acme', '--out', readOnly], empty: readOnly };
  }
  for (const [what, { args, empty }] of Object.entries(cases)) {
    refused(what, args);
    assert.deepEqual(readdirSync(empty), [], `${what}: the failed run left something behind`);
  }
});

// The run removes what it made, and nothing else: what was there before it is there after it.
test('a run that fails removes nothing that was there before it', () => {
  // A link that leads nowhere, where the skill would go: it looks like nothing is there.
  const linked = temp('linked');
  symlinkSync(path.join(linked, 'nowhere'), path.join(linked, 'acme'));
  refused('a link that leads nowhere at the skill\'s place', ['--name', 'acme', '--out', linked]);
  assert.ok(lstatSync(path.join(linked, 'acme')).isSymbolicLink(), 'the link that was there before the run is gone');

  if (process.getuid?.() === 0) return; // the administrator may enter anywhere
  // An --out that is there, in a folder that cannot be entered: it looks like it is yet to be made.
  const locked = temp('locked');
  mkdirSync(path.join(locked, 'skills'));
  writeFileSync(path.join(locked, 'skills', 'kept.txt'), '');
  chmodSync(locked, 0o000);
  try {
    refused('an --out in a folder that cannot be entered', ['--name', 'acme', '--out', path.join(locked, 'skills')]);
  } finally {
    chmodSync(locked, 0o700);
  }
  assert.deepEqual(readdirSync(path.join(locked, 'skills')), ['kept.txt']);
});

test('a skill that is already there is never overwritten (exit 2)', () => {
  const out = temp('out');
  assert.equal(scaffold(['--name', 'acme', '--out', out]).status, 0);
  const before = readFileSync(path.join(out, 'acme', 'SKILL.md'), 'utf8');
  const again = scaffold(['--name', 'acme', '--title', 'Another', '--out', out]);
  assert.equal(again.status, 2, again.out);
  assert.equal(readFileSync(path.join(out, 'acme', 'SKILL.md'), 'utf8'), before);
});

// ---------------------------------------------------------------- the real output, scaffolded once
//
// Three different words for name, title and capture, so a placeholder filled with the wrong one shows.

const NAME = 'acme-banking';
const TITLE = 'Acme Banking Group';
const CAPTURE = 'acme-core';
const SKILLS = temp('skills');
const MADE = scaffold(['--name', NAME, '--title', TITLE, '--capture', CAPTURE, '--out', SKILLS]);
const SKILL = path.join(SKILLS, NAME);
const entry = () => readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8');
const where = (text, index) => `SKILL.md:${text.slice(0, index).split('\n').length}`;
const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Is this path in the tree, letter for letter? A file system that ignores case says yes to
// `Spec.md` for `spec.md`, and the next machine says no.
const inTree = (root, rel) => rel.split('/').filter(Boolean).every((part, i, parts) => readdirSync(path.join(root, ...parts.slice(0, i))).includes(part));

test('the scaffold these tests read was written', () => {
  assert.equal(MADE.status, 0, MADE.out);
  assert.doesNotMatch(filesUnder(SKILL).map((f) => readFileSync(path.join(SKILL, f), 'utf8')).join('\n'), /\{\{[A-Z_]+\}\}/, 'a placeholder was left unfilled');
  // The one file the script writes that is in neither the template nor the scaffold: what to do next.
  assert.match(readFileSync(path.join(SKILL, 'captures', CAPTURE, 'README.md'), 'utf8'), /capture pending/);
});

// ---------------------------------------------------------------- reachability
//
// A reference is reachable when the entry file names it, or a reference that is itself reachable
// does. The references are the engine's and the skill's own (`references/` in both). A reference is
// named by its file name, bare (`x.md`, `./x.md`) or with the folder it is in
// (`ENGINE/references/x.md`). With any other folder in front, the name is of something else: a web
// address, a path that is wrong. Inside an HTML comment it is shown to no reader.
//
// What is not a hop, on purpose. CONTRACT.md: its tree diagram lists every reference by rule (the
// document tests hold it to that), so through it nothing could ever be unreachable. The skill's
// other documents: none leads to a reference that nothing else names today, so a reference
// that came to hang on one alone would be reported here, and would get its line in the index.

// References nothing an agent loads will name, each with the reason. An excuse fails when its file
// is gone, and when the file has become reachable.
const NOT_NAMED = new Map([]);

function reachability() {
  const md = (dir) => filesUnder(dir).filter((f) => f.endsWith('.md'));
  const references = [
    ...md(path.join(ENGINE, 'references')).map((f) => ({ id: `ENGINE/references/${f}`, file: path.join(ENGINE, 'references', f) })),
    ...md(path.join(SKILL, 'references')).map((f) => ({ id: `references/${f}`, file: path.join(SKILL, 'references', f) })),
  ].map((n) => ({ ...n, mention: new RegExp(`(?<![\\w./~-])([\\w.~/-]*/)?${escaped(path.basename(n.file))}(?![\\w-])`, 'g') }));
  const names = (node, text) => [...text.matchAll(node.mention)].some(([whole, folder]) => !folder || /^(\.\.?\/)+$/.test(folder) || whole.endsWith(node.id.slice(node.id.indexOf('references/'))));
  const reached = new Set();
  const toRead = [entry()];
  while (toRead.length) {
    const text = toRead.pop().replace(/<!--[\s\S]*?-->/g, '');
    for (const node of references) {
      if (reached.has(node.id) || !names(node, text)) continue;
      reached.add(node.id);
      toRead.push(readFileSync(node.file, 'utf8'));
    }
  }
  return { references, reached };
}

test('every reference is named by the entry file, or by a reference reachable from it', () => {
  const { references, reached } = reachability();
  assert.ok(references.length >= 20, `only ${references.length} references found: the reader has gone blind`);
  const names = references.map((r) => path.basename(r.file));
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], 'two references share a file name: naming by file name no longer tells them apart');
  const orphans = references.filter((r) => !reached.has(r.id) && !NOT_NAMED.has(r.id)).map((r) => r.id);
  assert.deepEqual(orphans, [], 'nothing an agent loads names these: give each a line in the module index of skill-template.md (or in the reference that leads to it)');
  for (const id of NOT_NAMED.keys()) {
    assert.ok(references.some((r) => r.id === id), `the excuse for ${id} names no reference: delete it`);
    assert.ok(!reached.has(id), `${id} is reachable now: delete its excuse`);
  }
});

// ---------------------------------------------------------------- paths the entry file names

// Paths the entry file names that a fresh scaffold does not have, each with the reason.
// An excuse fails when the path exists after all, and when the entry file no longer names it.
const AFTER_CAPTURE = new Map([
  [`captures/${CAPTURE}/design-lock.json`, 'the lock is captured, never scaffolded: its absence is the blocking gate the entry file opens with'],
  [`captures/${CAPTURE}/illustrations/INDEX.md`, 'an imagery library exists only when the capture has one, and the entry file says "if"'],
  ['MANIFEST.json', 'the imagery library\'s manifest, beside the INDEX.md above, under the same "if"'],
]);

const FILE_NAME = /\.(md|json|mjs|cjs|js|css|html|png|svg|woff2)$/;

test('every path the entry file names exists, in the skill or in the engine', () => {
  const text = entry();
  const inSkill = under(SKILL);
  const there = (p) => inSkill.includes(p) || inSkill.includes(`${p}/`);
  // A name with no folder in front of it is found by looking: anywhere in the skill, or among the
  // engine's scripts and references. A path is read from the skill's folder, or from the capture's
  // (the lock's neighbours are named from there): a tail that happens to match is not the path.
  const found = (word) => {
    const p = word.replace(/\/$/, '');
    if (p.includes('/')) return there(p) || there(`captures/${CAPTURE}/${p}`);
    return inSkill.some((q) => q.replace(/\/$/, '').split('/').at(-1) === p) || ['scripts', 'references'].some((dir) => readdirSync(path.join(ENGINE, dir)).includes(p));
  };
  const wrong = [];
  const used = new Set();
  let seen = 0;
  for (const span of text.matchAll(/`([^`\n]+)`/g)) {
    for (const raw of span[1].split(/\s+/)) {
      let word = raw.replace(/[,.;:)]+$/, '').replace(/^\(/, '');
      if (!(word.includes('/') || FILE_NAME.test(word))) continue;
      // A word with a blank in it (`scripts/<name>.mjs`, `references/*.md`) is held as far as its last whole folder.
      const blank = word.search(/[<>*{}…|[\]=@]/);
      if (blank !== -1) word = word.slice(0, word.lastIndexOf('/', blank) + 1);
      if (!word) continue;
      seen += 1;
      const engine = word.match(/^(?:ENGINE|~\/\.claude\/fidelity-machine)\/(.*)$/);
      if (engine) { if (!inTree(ENGINE, engine[1])) wrong.push(`${where(text, span.index)} names \`${word}\`, which is not in the engine`); continue; }
      if (AFTER_CAPTURE.has(word)) {
        used.add(word);
        assert.ok(!found(word), `${word} is in a fresh scaffold now: delete its excuse`);
        continue;
      }
      if (!found(word)) wrong.push(`${where(text, span.index)} names \`${word}\`, which a fresh scaffold does not have`);
    }
  }
  assert.deepEqual(wrong, []);
  assert.ok(seen >= 40, `only ${seen} paths were read: the reader has gone blind`);
  for (const k of AFTER_CAPTURE.keys()) assert.ok(used.has(k), `the entry file no longer names ${k}: delete its excuse`);
});

// ---------------------------------------------------------------- frontmatter and size

function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(m, 'the entry file does not open with a frontmatter block');
  return Object.fromEntries(m[1].split('\n').map((line) => { const at = line.indexOf(': '); return [line.slice(0, at), line.slice(at + 2)]; }));
}

// What a name may be (lowercase kebab-case, 64 characters at most) is decided by the scaffolder, which
// refuses every other name before it writes: those refusals are held above, the limit here.
test('the entry file\'s name is its folder, and a name of exactly 64 characters is taken', () => {
  assert.equal(frontmatter(entry()).name, path.basename(SKILL));
  const out = temp('out');
  const longest = 'a'.repeat(64);
  const r = scaffold(['--name', longest, '--out', out]);
  assert.equal(r.status, 0, r.out);
  assert.equal(frontmatter(readFileSync(path.join(out, longest, 'SKILL.md'), 'utf8')).name, longest);
});

test('the entry file\'s description says the skill is never triggered automatically', () => {
  // The clause section 7 of the template turns into an eval: the skill is invoked, never guessed at.
  assert.match(frontmatter(entry()).description, /NEVER trigger automatically/);
});

// The title is written into the description as often as the template names it, so the longest title
// that fits is found by counting. (Named twice in an odd number of other characters, it cannot land
// the description on 1,024 exactly: the nearest it comes is one short and one over.)
test('a description is 1,024 characters at most: the longest title that fits is taken, one character more is refused and nothing is written', () => {
  const template = readFileSync(path.join(ENGINE, 'skill-template.md'), 'utf8').match(/^description: (.*)$/m)[1];
  const times = template.split('{{SYSTEM_TITLE}}').length - 1;
  const others = template.replaceAll('{{SYSTEM_TITLE}}', '').length;
  const longest = Math.floor((1024 - others) / times);
  const fits = temp('out');
  const taken = scaffold(['--name', 'acme', '--title', 'x'.repeat(longest), '--out', fits]);
  assert.equal(taken.status, 0, taken.out);
  assert.equal(frontmatter(readFileSync(path.join(fits, 'acme', 'SKILL.md'), 'utf8')).description.length, others + times * longest, 'the scaffolder measures something other than the description it writes');
  const out = temp('out');
  const refused = scaffold(['--name', 'acme', '--title', 'x'.repeat(longest + 1), '--out', out]);
  assert.equal(refused.status, 2, refused.out);
  assert.match(refused.out, /new-system: .*description.*1,?024/);
  assert.deepEqual(readdirSync(out), []);
});

// The entry file is the one file every session loads whole. Measured on the scaffold above
// (2026-12-08: 15,383 bytes), with about a sixth of headroom. Raise it on purpose, in the change that
// grows the file, and say there what was worth every session's context.
const ENTRY_CEILING_BYTES = 18000;

test('the entry file stays under its size ceiling', () => {
  const bytes = Buffer.byteLength(entry());
  assert.ok(bytes <= ENTRY_CEILING_BYTES, `SKILL.md is ${bytes} bytes; the ceiling is ${ENTRY_CEILING_BYTES}. Move detail into a reference and leave a line in the module index.`);
});
