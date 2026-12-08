#!/usr/bin/env node
// new-system.mjs — scaffold a per-design-system fidelity skill bound to the shared engine.
//
//   node ~/.claude/fidelity-machine/scripts/new-system.mjs --name acme-banking \
//        [--title "Acme Banking"] [--capture acme-banking] [--out <skills folder>]
//
// Creates ~/.claude/skills/<name>/ with a SKILL.md instantiated from the engine's
// skill-template.md plus the full project tree from the engine's skill-scaffold/ (durable
// docs, evals, gauntlet lanes, capture ledgers, formats + template skeletons, tool
// contracts), every file with {{SYSTEM_NAME}} / {{SYSTEM_TITLE}} / {{CAPTURE_NAME}} filled
// in. The capture dir awaits the capture flow (references/spec-capture.md).
// --out <skills folder> writes <skills folder>/<name>/ instead (a project's own skills folder,
// or a temp folder for a test); the skill then names its lock from its own folder and the
// engine as ENGINE, so no file in it holds a path of the machine it was made on.
// --name is the folder and the skill's name: lowercase letters, digits and single hyphens,
// starting with a letter, 64 characters at most. --title is one line of text.
// Refuses to overwrite an existing skill, and removes what it made when a write fails (exit 2).
// Exit codes per CONTRACT.md: 0 ok · 2 setup.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ENGINE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function fail(msg) {
  console.error(`new-system: ${msg} (exit 2 — setup/usage error)`);
  process.exit(2);
}

const FLAGS = ['--name', '--title', '--capture', '--out'];
const args = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--help' || a === '-h') {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 18).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    process.exit(0);
  }
  if (!a.startsWith('--')) fail(`unexpected argument "${a}" — flags only; see --help`);
  if (!FLAGS.includes(a)) fail(`unknown flag "${a}" — see --help`);
  const value = argv[++i];
  if (!value || value.startsWith('--')) fail(`${a} needs a value`);
  args[a.slice(2)] = value;
}

const name = args.name;
if (!name) fail('--name is required (kebab-case, becomes the folder + /slash-command)');
if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) fail(`--name ${JSON.stringify(name)} must be kebab-case (lowercase letters, digits, single hyphens between them)`);
if (name.length > 64) fail(`--name is ${name.length} characters; a skill's name is 64 at most`);
const title = args.title ?? name.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
// The title is written into SKILL.md's frontmatter as it stands: a line break in it would start a
// line of its own there, a key nobody wrote. (The name and the capture cannot hold one: see their rules.)
if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(title)) fail('--title must be one line of text: it holds a line break or another control character');
const capture = args.capture ?? name;
if (!/^[a-z][a-z0-9-]*$/.test(capture)) fail(`--capture ${JSON.stringify(capture)} must be kebab-case`);

const skillsDir = args.out === undefined ? path.join(homedir(), '.claude', 'skills') : path.resolve(args.out);
const skillDir = path.join(skillsDir, name);
if (existsSync(skillDir)) fail(`skill already exists at ${skillDir} — refusing to overwrite; pick another --name or remove it first`);
// What is already there on the way to the skill has to be a folder.
let above = skillsDir;
while (!existsSync(above)) above = path.dirname(above);
if (!statSync(above).isDirectory()) fail(`cannot write ${skillDir}: ${above} is not a folder`);

const templatePath = path.join(ENGINE, 'skill-template.md');
if (!existsSync(templatePath)) fail(`engine template missing at ${templatePath}`);
const scaffoldDir = path.join(ENGINE, 'skill-scaffold');
if (!existsSync(scaffoldDir)) fail(`engine scaffold missing at ${scaffoldDir}`);

// The template names the lock in a skill's default home. A skill written elsewhere (a project's
// folder, committed and read on other machines) names it from its own folder instead.
const LOCK_AT_HOME = '`~/.claude/skills/{{SYSTEM_NAME}}/captures/{{CAPTURE_NAME}}/design-lock.json`';
const LOCK_IN_SKILL = '`captures/{{CAPTURE_NAME}}/design-lock.json` (a path from this skill\'s own folder, the one this file is in)';

function instantiate(src) {
  const out = readFileSync(src, 'utf8')
    .replaceAll(LOCK_AT_HOME, args.out === undefined ? LOCK_AT_HOME : LOCK_IN_SKILL)
    .replaceAll('{{SYSTEM_NAME}}', name)
    .replaceAll('{{SYSTEM_TITLE}}', title)
    .replaceAll('{{CAPTURE_NAME}}', capture);
  if (/\{\{[A-Z_]+\}\}/.test(out)) fail(`${src} still contains unfilled {{PLACEHOLDER}}s — template/scaffold and scaffolder are out of sync`);
  return out;
}

function instantiateTree(srcDir, dstDir) {
  mkdirSync(dstDir, { recursive: true });
  for (const e of readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, e.name);
    if (e.isDirectory()) instantiateTree(src, path.join(dstDir, e.name));
    else writeFileSync(path.join(dstDir, e.name), instantiate(src));
  }
}

const skillMd = instantiate(templatePath);
const description = skillMd.match(/^description: (.*)$/m)?.[1] ?? '';
if (description.length > 1024) fail(`the description in SKILL.md comes to ${description.length} characters with this --title; a skill's description is 1,024 at most`);

const captureDir = path.join(skillDir, 'captures', capture);
// The engine in the note on what to do next: where it is on this machine, or, in a skill written
// with --out, under the name SKILL.md gives it.
const engine = args.out === undefined ? ENGINE : 'ENGINE';
let made; // the first folder this run made: all it writes is inside it
try {
  made = mkdirSync(skillDir, { recursive: true });
  writeFileSync(path.join(skillDir, 'SKILL.md'), skillMd);
  mkdirSync(path.join(captureDir, 'fonts'), { recursive: true });
  mkdirSync(path.join(captureDir, 'reference'), { recursive: true });
  writeFileSync(path.join(captureDir, 'README.md'),
    `# ${title} — capture pending\n\n` +
    `No design-lock.json yet. Run the capture flow (${engine}/references/spec-capture.md):\n` +
    `1. Authorize the Figma MCP; get node-specific design links (tokens page, component sheet, screens).\n` +
    `2. Model calls get_variable_defs / get_metadata / get_screenshot → writes capture.json here.\n` +
    `3. node ${engine}/scripts/capture-figma.mjs --input capture.json --out design-lock.json\n` +
    `4. Add fonts (woff2 into fonts/, wired into the lock's fonts[]), signatures/donts, content layer.\n` +
    `5. node ${engine}/scripts/adherence-lint.mjs --lock design-lock.json\n\n` +
    `The skill's blocking gate refuses generation until this lock exists and lints clean.\n` +
    (args.out === undefined ? '' : `\nENGINE is the engine's folder, as this skill's SKILL.md names it.\n`));
  instantiateTree(path.join(scaffoldDir, 'root'), skillDir);
  instantiateTree(path.join(scaffoldDir, 'capture'), captureDir);
} catch (err) {
  // A folder that cannot be written is "could not look", not a finding: exit 2, and no half-made
  // skill. Only what this run made is removed, and a clean-up that fails does not change the answer.
  if (made) try { rmSync(made, { recursive: true, force: true }); } catch { /* the message below stands */ }
  fail(`cannot write ${skillDir}: ${err.message}`);
}

console.log(`scaffolded: ${skillDir}`);
console.log(`  SKILL.md            — /${name} slash command (registers on next session/skill reload)`);
console.log(`  AXIOMS · DECISIONS · LESSONS · REGENERATE · CHANGELOG — durable docs, fill as decisions land`);
console.log(`  evals/ · gauntlet/LANES.md · references/playbook.md · tools/README.md — contracts to build against`);
console.log(`  captures/${capture}/ — awaiting capture (see its README.md); ledgers, formats.json and templates/ scaffolded`);
console.log(`engine: ${ENGINE} (shared — do not copy scripts into the skill)`);
