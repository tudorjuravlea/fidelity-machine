#!/usr/bin/env node
/**
 * capture-code.mjs — rung 2 of the capture ladder (references/spec-capture.md): the design tokens a
 * codebase DECLARES, read as text into the bundle capture-figma.mjs takes.
 *
 *   <root>/**  ──▶  capture.json { variableDefs, codeCapture }  ──▶  capture-figma.mjs --input … --out <lock>
 *
 * It reads files and executes nothing: its only imports are the file system and paths, and the
 * capture-code test scans this file for the spellings that load or run code, reach the network or
 * read the environment. It writes one file, the bundle at --out, and no lock: capture-figma.mjs
 * stays the one writer. --out may not lie inside --root and may not be a link.
 *
 * THE RULE OF THIS READER: a value is carried only when the text alone decides it. Everything else
 * it read is listed with its file and line and the reason. A value listed as not carried is a
 * correct result; this reader never picks a winner and never repairs a value.
 *
 * WHAT IT READS
 *   CSS custom properties   in .css, .scss and .less, each with the scope it was declared in:
 *                           :root, html, :host and Tailwind v4 `@theme { … }` are the light scheme
 *                           (so are .light and [data-theme="light"]); .dark, [data-theme="dark"]
 *                           (any data-*theme|mode|scheme attribute) and a root scope inside
 *                           `@media (prefers-color-scheme: dark)` are the dark one; `@layer` is
 *                           seen through. Every other scope is kept with the entry and reaches no
 *                           lock slot: a named theme, a component selector, a nested rule, a
 *                           declaration under @supports or any other condition, a light selector
 *                           inside a dark media query (and the reverse), an at-rule it does not know.
 *   SCSS `$name: value;`    at the top level of a file, when the value is exactly one reference to
 *   Less `@name: value;`    another top-level variable, or text a family below takes as it stands.
 *                           Nothing is evaluated: `darken(…)`, `4px * 2` and a map fit no family.
 *   `*.tokens.json`         in the Design Tokens Community Group shape: a `$value` that is a string,
 *                           a number or `{ value, unit }`, and a `{group.token}` alias. A scheme is
 *                           read only where the engine writes one: `color.light.<slot>` and
 *                           `color.dark.<slot>`. A `light` or `dark` segment anywhere else may be a
 *                           scheme or a shade, so that token is listed and not carried. A key
 *                           written twice in one object is listed with its line, and nothing
 *                           under that name is carried: JSON keeps one of the two and the
 *                           other is not seen. A token whose name is over the name bound is
 *                           listed by the head of its name, without a line.
 *
 * REFERENCES. `var(--x)`, a lone `$x`, a lone `@x` and a lone `{a.b}` are resolved, and the entry
 * says where each came from (tier "derived"; a literal is "measured").
 *   - One name, one value. Every declaration of the name in the scheme is looked at, in every
 *     file and under every selector that is that scheme. If they do not all give one value, the
 *     name is not settled: no declaration of it is carried (the entry says `not-settled`) and
 *     nothing that refers to it is. Order, specificity, @layer
 *     and "the same file first" are not weighed: the cascade is not computed, and which
 *     stylesheet a page loads last is not in the text. Two declarations in one rule are no
 *     exception.
 *   - A dark declaration reads the dark declarations of what it refers to, and the light ones
 *     where dark has none. That is what a dark scope means. But when it gets there through a
 *     light declaration that itself refers to a name the dark scheme declares again, the answer
 *     depends on which element carries the dark scope, which the text does not say: unresolved.
 *     For the same reason a light entry is never copied into the dark scheme; one whose value
 *     would differ there is listed under `darkNotCarried`.
 *   - A var() fallback is recorded, not used: the variable may be set by code this reader does
 *     not see. A var() written against other characters (`var(--n)px`) is unresolved: CSS does not
 *     join them. A reference inside a quoted string is text, not a reference.
 *   - A reference to nothing, to a name that is not settled, or to a declaration that was not
 *     read is listed under `unresolved` with no value. A cycle is listed under `cycles`.
 *
 * NAME -> FAMILY (the key written into variableDefs; capture-figma.mjs derives the lock from it).
 *   The name without its sigil is matched against the family words capture-figma knows, longest
 *   first, plus `ease`: `--radius-control` -> "radius/control", `$shadow-raised` -> "elevation/raised",
 *   `--z-overlay` -> "z-index/overlay", `--motion-ease-standard` -> "easing/standard".
 *   A value that is a colour goes to colours whatever its name says: "color/<light|dark>/<slot>",
 *   the slot being the name without a leading colour word. Only colours are held per scheme; any
 *   other family declared in a dark scope is kept and not carried.
 *
 * VALUE GRAMMARS. A value is carried into a family only when the whole of it is that family's
 * notation, each narrower than (or equal to) what capture-figma accepts, so that a key in
 * variableDefs is a value in the lock:
 *   colour       #rgb #rgba #rrggbb #rrggbbaa, or one rgb() rgba() hsl() hsla() lab() lch()
 *                oklab() oklch() color() call holding numbers, percentages, `none`, a hue angle
 *                and (in color()) a colour space. No named colour, no bare channel list.
 *   spacing      0 or whole px          radius, blur   0 or px     font size   px     breakpoint   px above 0
 *   shadow       `none`, or layers of [inset] 2 to 4 lengths (0 or px) and at most one colour
 *   duration     a number with ms or s  easing   a keyword, cubic-bezier(), steps() or linear()
 *   opacity      0 to 1, or 0% to 100%  z-index  a whole number
 *   typography   only as the engine writes it, `--font-<role>-{family,size,weight,line-height,
 *                letter-spacing}`, and only a whole role (family, size, weight and line-height
 *                all carried). A family is ONE name, quoted or bare: a font stack is listed, not
 *                carried, because a lock role holds one family and capture-figma would write the
 *                stack back as a single quoted name. Weight: a number, normal or bold.
 *                Line-height: a number or %. Letter-spacing: 0, em or %.
 *   Two declarations that reach one key with one value are one; with two values they are a
 *   conflict and neither is carried. Values are compared as text. Whatever fits no family, or
 *   fits one with a value outside its grammar, is listed under `unclassified` with the reason.
 *
 * WHAT IT DOES NOT READ, and says so in the bundle:
 *   - JavaScript and TypeScript theme configs. A file named like one (tailwind.config.*, theme.*,
 *     tokens.*, …), a file that calls a theme factory and a file named like a token file that is
 *     not *.tokens.json are listed under `presentNotRead`; they are found by a text search, never
 *     parsed or run. A script or page over --max-bytes is not searched and is named under
 *     `limits.notSearched`.
 *   - A declaration whose value cannot be read as text: empty, over the value limit, cut off by
 *     the end of the file, interpolated, or holding a Less variable. It is listed under `notRead`,
 *     kept as an entry with no value, and unsettles its name: nothing that refers to it is carried.
 *     So does a preprocessor variable set inside a control block or with !global.
 *   - A variable declared inside a block, the body of a mixin or function, a name that is not
 *     plain letters, digits, _ and -, minified files, indented Sass, a composite `$value`, a
 *     .json file with no `$value` in it: each is listed under `notRead`.
 *   - Custom properties inside a <style> block of an .html, .vue or .svelte file: the file is
 *     listed under `notRead` with the line of the block.
 *   - `@import`, `@use` and `@forward` are not followed. Every stylesheet under the root is read
 *     on its own, and one that comes from outside it (a package) is not read at all.
 *   And what no text in the tree can show, so nothing is said of it: the tokens a package
 *   provides (a framework's default theme) and anything the code builds at run time.
 *   It does not parse CSS: it is a tokenizer for declarations, blocks, strings and comments. A
 *   line is the line a declaration starts on; in a file written on one line that is 1 for all.
 *
 * BOUNDS. Two kinds, both in `codeCapture.limits`.
 *   Bounds that stop the read. Past any of them the bundle says `complete: false`, holds no
 *   variableDefs, and the exit is 6: --max-files entries visited; a token file over --max-bytes;
 *   20000 declarations in all; blocks nested over 32 deep, or a token file with more than 32
 *   brackets open at once under its top level (what a $value holds counted; looked at before
 *   the file is parsed, and nothing of such a file is read); a file or folder that could not
 *   be opened.
 *   Bounds that set one item aside by name and let the read go on: a name over 100 characters and
 *   a value over 1000 are not read; a value with more than 8 references, a chain of references
 *   over 16 deep (counted from the literal, so the order of the lines does not matter) and a
 *   value that passes 1000 characters once its references are filled in are unresolved; a
 *   selector over 200 characters is cut and its declarations are kept as a scope a lock does not
 *   hold. Every file is read in one pass, and the bundle grows in proportion to the text read.
 *   It never follows a symlink under the root (each is named under `walk.symlinksNotFollowed`;
 *   the root itself may be one, since it is the folder you named) and never enters node_modules,
 *   build output (dist, build, out, coverage) or a dot-folder.
 *
 * DETERMINISTIC: the same tree gives the same bytes. Paths are relative to the root, everything is
 * sorted, there is no timestamp and no absolute path in the bundle.
 *
 * Exit codes (CONTRACT.md): 0 = the read was complete and variableDefs holds at least one key, each
 * a value capture-figma puts in the lock · 2 = usage, a root that cannot be read, an --out that
 * cannot be written (a folder, a link, inside the root, no permission), or an error this script
 * did not expect, as one line · 6 = inconclusive: no declared token was read, none reaches a lock
 * slot, or a bound stopped the read. On 6 the bundle is still written, so no older one is left
 * in its place, and it holds codeCapture without variableDefs: capture-figma refuses it.
 */

import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const DEFAULT_MAX_FILES = 20000;
const DEFAULT_MAX_BYTES = 1048576;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'out', 'coverage']);
const MAX_DECLARATIONS = 20000;   // in all; past it the read stops
const MAX_DEPTH = 32;             // nested blocks, or brackets of a token file under its top level; past it the read stops
const MAX_HOPS = 16;              // references from a literal to the entry that needs it; a real chain is a handful
const MAX_REFERENCES = 8;         // in one value
const MAX_NAME = 100;
const MAX_VALUE = 1000;
const MAX_SCOPE = 200;

// capture-figma.mjs's family words (its FAMILY_OF; that script runs on import, so the list cannot
// be shared, and the capture-code test holds the two in step) and `ease`, which code uses.
const FAMILY_OF = new Map(Object.entries({
  color: 'color', colors: 'color', colour: 'color', colours: 'color',
  spacing: 'spacing', space: 'spacing', gap: 'spacing',
  radius: 'radius', radii: 'radius', corner: 'radius', corners: 'radius',
  typography: 'typography', type: 'typography', font: 'typography', fonts: 'typography', text: 'typography',
  elevation: 'elevation', shadow: 'elevation', shadows: 'elevation',
  motion: 'motion',
  duration: 'duration', durations: 'duration',
  easing: 'easing', easings: 'easing', curve: 'easing', ease: 'easing',
  opacity: 'opacity', opacities: 'opacity', alpha: 'opacity',
  blur: 'blur', blurs: 'blur',
  'z-index': 'zindex', zindex: 'zindex', z: 'zindex',
  breakpoint: 'breakpoint', breakpoints: 'breakpoint',
}));
const FAMILY_WORDS = [...FAMILY_OF.keys()].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
const TYPE_PROPS = ['line-height', 'letter-spacing', 'family', 'size', 'weight'];
const ROLE_NEEDS = ['family', 'size', 'weight', 'line-height'];
const SCRIPT_EXT = /\.(?:js|cjs|mjs|ts|cts|mts|jsx|tsx)$/;
const CONFIG_NAME = /^(?:tailwind\.config|theme|tokens|design-tokens|stitches\.config|panda\.config|uno\.config)\.(?:js|cjs|mjs|ts|cts|mts|jsx|tsx)$/;
const TOKEN_LIKE = /(?:^|[.\-_])tokens?\.(?:json|json5|ya?ml)$|\.tokens$/;
const PAGE_EXT = /\.(?:html?|vue|svelte)$/;
const THEME_CALL = new RegExp(`\\b(${['createTheme', 'extendTheme', 'createVuetify', 'createStitches'].join('|')})\\s*\\(`);

const HELP = `capture-code.mjs — a codebase's declared design tokens, read as text into a capture bundle

Usage:
  node scripts/capture-code.mjs --root <dir> --out <capture.json> [--max-files <n>] [--max-bytes <n>]
  then: node scripts/capture-figma.mjs --input <capture.json> --out <design-lock.json> [--merge]

Flags:
  --root <dir>       The codebase to read. Nothing in it is executed, imported or changed.
  --out <file>       The bundle to write. Overwritten if it exists. It may not lie inside --root
                     and may not be a link or a folder.
  --max-files <n>    Entries of the tree to visit at most (default ${DEFAULT_MAX_FILES}).
  --max-bytes <n>    Largest token file to read (default ${DEFAULT_MAX_BYTES}).
  --help, -h         This text.

Read:  CSS custom properties with their scope (:root, html, :host, .dark, [data-theme=…],
       @media (prefers-color-scheme: dark), Tailwind v4 @theme), top-level SCSS $name and Less
       @name variables whose value is one reference or a plain value, and *.tokens.json (DTCG).
Carried into variableDefs: only a value the text alone decides and a family's notation takes
       whole (a colour, a px length, a shadow of lengths and a colour, a time, an easing, …).
Listed in the bundle and not carried: a name with two values and all that refers to it
       (conflicts, unresolved), a reference to nothing (unresolved), a cycle (cycles), a name or
       a value no family takes, a font stack, a typography role that is not whole (unclassified),
       a light value that differs in dark through an alias (darkNotCarried), what needs a
       preprocessor and custom properties in a <style> block of a page (notRead), JavaScript and
       TypeScript theme configs (presentNotRead).
Never entered: symlinks under the root, node_modules, dist, build, out, coverage, dot-folders.
Limits: ${MAX_DECLARATIONS} declarations and ${MAX_DEPTH} levels of nesting stop the read (exit 6). A name over
       ${MAX_NAME} characters, a value over ${MAX_VALUE}, more than ${MAX_REFERENCES} references in a value and a chain of
       references over ${MAX_HOPS} deep set that one item aside by name.

Exit codes (CONTRACT.md): 0 = the read was complete and at least one value reaches a lock slot ·
2 = usage, a root that cannot be read, an --out that cannot be written, or an unexpected error ·
6 = inconclusive: no declared token was read, none reaches a lock slot, or a bound stopped the
read. On 6 the bundle is written without variableDefs, so capture-figma.mjs refuses it.
`;

function fail(msg) {
  console.error(`capture-code: ${msg} (exit 2 = setup/usage error)`);
  process.exit(2);
}

function parseArgs(argv) {
  const args = { maxFiles: DEFAULT_MAX_FILES, maxBytes: DEFAULT_MAX_BYTES };
  const count = (flag, v) => (/^[1-9]\d{0,14}$/.test(v ?? '') ? Number(v) : fail(`${flag} needs a whole number above 0`));
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { console.log(HELP); process.exit(0); }
    else if (a === '--root') args.root = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--max-files') args.maxFiles = count(a, argv[++i]);
    else if (a === '--max-bytes') args.maxBytes = count(a, argv[++i]);
    else fail(`unknown flag "${a}" — run with --help for usage`);
  }
  if (!args.root) fail('--root <dir> is required');
  if (!args.out) fail('--out <capture.json> is required');
  return args;
}

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const kebab = (s) => String(s).toLowerCase().trim().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
const where = (e) => ({ name: e.name, file: e.file, line: e.line, scope: e.scope });
const head = (s) => (s.length > 60 ? `${s.slice(0, 60)}…` : s);

// ---------------------------------------------------------------- the walk

// Every regular file under the root in sorted order. A symlink is named and never followed, so
// nothing outside the root is reached and a link back into the tree cannot loop.
function walk(root, maxFiles) {
  const out = { files: [], seen: 0, filesSeen: 0, stopped: false, foldersSkipped: [], symlinks: [], unreadable: [] };
  const visit = (dir, relDir) => {
    let names;
    try { names = readdirSync(dir).sort(); } catch { out.unreadable.push(relDir || '.'); return; }
    for (const name of names) {
      const abs = path.join(dir, name);
      const rel = relDir ? `${relDir}/${name}` : name;
      let st;
      try { st = lstatSync(abs); } catch { out.unreadable.push(rel); continue; }
      if (out.seen >= maxFiles) { out.stopped = true; return; }
      out.seen += 1;
      if (st.isSymbolicLink()) out.symlinks.push(rel);
      else if (st.isDirectory()) {
        if (name.startsWith('.') || SKIP_DIRS.has(name)) out.foldersSkipped.push(rel);
        else visit(abs, rel);
        if (out.stopped) return;
      } else if (st.isFile()) { out.filesSeen += 1; out.files.push({ rel, abs, name: name.toLowerCase(), size: st.size }); }
    }
  };
  visit(root, '');
  return out;
}

// Where the bundle goes, checked before anything is read: a file that is not a link, in a folder
// that exists or can be made, outside the tree being read.
function outTarget(out, root) {
  const outPath = path.resolve(out);
  let st = null;
  try { st = lstatSync(outPath); } catch (err) { if (err.code !== 'ENOENT') fail(`cannot use --out ${outPath} (${err.code ?? err.message})`); }
  if (st?.isSymbolicLink()) fail(`--out ${outPath} is a symlink: the bundle is not written through a link`);
  if (st?.isDirectory()) fail(`--out ${outPath} is a folder: name the file to write`);
  if (st && !st.isFile()) fail(`--out ${outPath} is not a regular file`);
  let dir = path.dirname(outPath);   // the nearest folder that exists, made real, so a link on the way cannot hide where the file lands
  let real;
  for (;;) {
    try { real = realpathSync(dir); break; } catch (err) {
      if (err.code !== 'ENOENT' || path.dirname(dir) === dir) fail(`cannot use --out ${outPath} (${err.code ?? err.message})`);
      dir = path.dirname(dir);
    }
  }
  const rel = path.relative(root, path.join(real, path.relative(dir, outPath)));
  if (rel.split(path.sep)[0] !== '..' && !path.isAbsolute(rel)) fail(`--out ${outPath} is inside --root: this reader writes nothing into the tree it reads`);
  return outPath;
}

// ---------------------------------------------------------------- CSS, SCSS and Less as text

// Statements and blocks of a stylesheet, with the line each starts on. Comments are skipped,
// strings and url(…) are carried whole, and `;`, `{` and `}` count only outside parentheses, so
// text that looks like a declaration inside any of those is never one. Each character is looked
// at once. A block nested past MAX_DEPTH is not read: its frame is marked and what is inside is
// passed over.
function scan(text, lang, on) {
  const n = text.length;
  const stack = [];
  let i = 0; let line = 1; let buf = ''; let bufLine = 0; let paren = 0; let inUrl = false; let tail = ''; let custom = null;
  const add = (s, at = line) => { if (buf === '') { if (!s.trim()) return; bufLine = at; } buf += s; tail = s[s.length - 1]; };
  const take = () => { const t = buf.replace(/\s+/g, ' ').trim(); buf = ''; tail = ''; custom = null; return t; };
  const flush = (cut = false) => { const t = take(); if (t && !stack[stack.length - 1]?.deep) on.statement(t, bufLine, stack, cut); };
  const braces = () => {   // from the `{` at i to the `}` that closes it, as part of the value being read
    let depth = 0; let k = i;
    for (; k < n; k++) { if (text[k] === '\n') line += 1; if (text[k] === '{') depth += 1; else if (text[k] === '}') { depth -= 1; if (depth === 0) break; } }
    add(text.slice(i, k + 1)); i = k + 1;
  };
  while (i < n) {
    const ch = text[i];
    if (ch === '\n') { line += 1; add(' '); i += 1; continue; }
    if (inUrl) { if (ch === ')') { inUrl = false; paren -= 1; } add(ch); i += 1; continue; }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      for (let k = i; k < stop; k++) if (text[k] === '\n') line += 1;
      add(' '); i = stop; continue;
    }
    if (lang !== 'css' && ch === '/' && text[i + 1] === '/') { const end = text.indexOf('\n', i); i = end === -1 ? n : end; continue; }
    if (ch === '\\' && i + 1 < n) { if (text[i + 1] === '\n') line += 1; add(text.slice(i, i + 2)); tail = ''; i += 2; continue; }   // an escaped character is never structure
    if (ch === '"' || ch === "'") {
      const at = line;
      let k = i + 1;
      while (k < n && text[k] !== ch && text[k] !== '\n') { if (text[k] === '\\') { if (text[k + 1] === '\n') line += 1; k += 1; } k += 1; }
      const stop = text[k] === ch ? k + 1 : Math.min(k, n);
      add(text.slice(i, stop), at); i = stop; continue;
    }
    if (ch === '(') {
      paren += 1; add(ch); i += 1;
      if (/(?:^|[^\w-])url\($/i.test(text.slice(Math.max(0, i - 5), i)) && !/^\s*["']/.test(text.slice(i, i + 40))) inUrl = true;
      continue;
    }
    if (ch === ')') { if (paren > 0) paren -= 1; add(ch); i += 1; continue; }
    if (paren === 0 && ch === '{') {
      if (tail === '#' || tail === '@') { braces(); continue; }   // #{…} and @{…}: interpolation, not a block
      custom ??= /^\s*--[^\s:;{}]*\s*:/.test(buf);
      if (custom) { braces(); continue; }                          // --name: { … } is a value, not a rule
      const startLine = buf === '' ? line : bufLine;
      const t = take();
      const frame = { prelude: t.length > MAX_SCOPE ? `${t.slice(0, MAX_SCOPE)}…` : t, long: t.length > MAX_SCOPE, line: startLine, hits: 0, deep: stack.length >= MAX_DEPTH };
      if (frame.deep) on.tooDeep(frame.line); else on.open(frame);
      stack.push(frame); i += 1; continue;
    }
    if (paren === 0 && ch === '}') { flush(); const frame = stack.pop(); if (frame && !frame.deep) on.close(frame); i += 1; continue; }
    if (paren === 0 && ch === ';') { flush(); i += 1; continue; }
    add(ch); i += 1;
  }
  flush(paren > 0);
}

const ROOT_KINDS = new Set(['light', 'dark']);
// What one selector names: the root, a light or a dark scheme, some other theme, or anything else.
function selectorKind(selector) {
  const rest = selector.trim().replace(/^(?::root|html|:host)(?![\w-])\s*/i, '');
  if (rest === '') return selector.trim() ? 'root' : 'local';
  const m = /^(?:\.(dark|light)|\[data-[\w-]*(?:theme|mode|scheme)[\w-]*\s*=\s*["']?([\w-]+)["']?\s*\])$/i.exec(rest);
  if (!m) return 'local';
  const v = (m[1] ?? m[2]).toLowerCase();
  return v === 'dark' || v === 'light' ? v : 'theme';
}
// The parts of s between sep, outside parentheses and brackets. Empty parts are kept.
function splitTop(s, sep) {
  const parts = []; let depth = 0; let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth += 1; else if (ch === ')' || ch === ']') depth -= 1;
    if (ch === sep && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch;
  }
  parts.push(cur.trim());
  return parts;
}

// The scope a declaration sits in, from the blocks around it: its text (the at-rules and the
// selector, as written) and what kind of scope that is. A selector list that names two kinds
// (`:root, .card`) is two scopes, so two entries.
function scopesOf(stack) {
  let media = null; let conditional = false; let other = false; let rootAt = false; let selFrame = null; let nested = false;
  for (const f of stack) {
    if (!f.prelude.startsWith('@')) { if (selFrame) nested = true; else selFrame = f; continue; }
    const name = /^@([\w-]+)/.exec(f.prelude)?.[1].toLowerCase();
    if (name === 'layer') continue;
    if (name === 'theme') rootAt = true;
    else if (name === 'media') {
      const q = f.prelude.slice(6).toLowerCase().replace(/\s+/g, '');
      const scheme = q === '(prefers-color-scheme:dark)' ? 'dark' : q === '(prefers-color-scheme:light)' ? 'light' : null;
      if (!scheme || (media && media !== scheme)) conditional = true; else media = scheme;
    } else if (['supports', 'container', 'scope', 'starting-style', 'document'].includes(name)) conditional = true;
    else other = true;
  }
  const all = stack.map((f) => f.prelude).join(' ') || 'top level';
  if (stack.some((f) => f.long)) return [{ scope: all, kind: 'local', cut: true }];
  if (!selFrame) return [{ scope: all, kind: other || !rootAt ? 'local' : conditional ? 'conditional' : media ?? 'light' }];
  if (nested || other) return [{ scope: all, kind: 'local' }];
  const groups = new Map();
  for (const sel of splitTop(selFrame.prelude, ',')) { const k = selectorKind(sel); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(sel); }
  return [...groups].map(([k, sels]) => ({
    scope: stack.map((f) => (f === selFrame ? sels.join(', ') : f.prelude)).join(' '),
    kind: k === 'local' ? 'local' : conditional ? 'conditional' : k === 'theme' ? 'theme' : k === 'root' ? media ?? 'light' : media && media !== k ? 'local' : k,
  }));
}

const FLAGS = /\s*!(?:default|global|important)\b/gi;
const DECL = /^(--[A-Za-z0-9_-]+|\$[A-Za-z0-9_-]+|@[A-Za-z0-9_-]+)\s*:\s*(.*)$/s;
function readStylesheet(text, lang, file, found) {
  const notRead = (line, what) => found.notRead.push({ file, line, what });
  scan(text, lang, {
    open(frame) {
      const p = frame.prelude;
      if (lang === 'scss' && /^@(?:mixin|function|include|if|else|each|for|while)\b/.test(p)) { frame.preproc = p; frame.control = /^@(?:if|else|each|for|while)\b/.test(p); }
      else if (lang === 'less' && /^[.#][\w-]+\s*\(/.test(p)) frame.preproc = `mixin ${p}`;
      else if (lang === 'less' && /^@[\w-]+\s*:$/.test(p)) frame.preproc = `detached ruleset ${p.slice(0, -1).trim()}`;
    },
    close(frame) {
      if (frame.preproc && frame.hits > 0) notRead(frame.line, `${frame.preproc}: ${frame.hits} declaration${frame.hits === 1 ? '' : 's'} inside ${frame.hits === 1 ? 'is' : 'are'} not read (what it writes depends on where it is used)`);
    },
    tooDeep(line) { found.deep(file, line); },
    statement(text1, line, stack, cut) {
      const m = DECL.exec(text1);
      const variable = m && m[1][0] !== '-' && (m[1][0] === '$') === (lang === 'scss') && (m[1][0] === '@') === (lang === 'less');
      // A control block, or !global from anywhere, can set a top-level variable: its name is then not settled by the text.
      const unsettles = (frame) => variable && m[1].length <= MAX_NAME && (frame?.control || /!global\b/i.test(m[2]))
        && found.add({ name: m[1], syntax: lang, file, line, scope: 'top level', kind: 'light', unread: 'set from inside a block, so the text does not say when' });
      const inside = [...stack].reverse().find((f) => f.preproc);
      if (inside) { if (/^(?:--|\$|@[\w-]+\s*:)/.test(text1)) inside.hits += 1; unsettles(inside); return; }
      if (!m) {
        if (text1.startsWith('--')) notRead(line, `${head(text1)}: not read as a custom property (a name is letters, digits, _ and -, then a colon${lang === 'css' ? '' : '; an interpolated name needs the preprocessor'})`);
        else if (lang === 'scss' && text1.startsWith('$')) notRead(line, `${head(text1)}: not read as a variable (a name is letters, digits, _ and -, then a colon)`);
        else if (lang === 'less' && /^@[^\s:(]*\s*:/.test(text1)) notRead(line, `${head(text1)}: not read as a variable (a variable variable needs the preprocessor)`);
        else if (lang === 'scss' && /^@include\b/.test(text1) && (stack.length === 0 || scopesOf(stack).some((s) => ROOT_KINDS.has(s.kind)))) notRead(line, `${head(text1)}: what the mixin writes here is not known`);
        return;
      }
      const name = m[1]; const raw = m[2].trim();
      if (name[0] !== '-' && !variable) return;   // a $name in Less or plain CSS, an @name in SCSS or plain CSS: not a variable of this file
      if (name.length > MAX_NAME) { notRead(line, `${head(name)}: a name over ${MAX_NAME} characters is not read`); return; }
      if (variable && stack.length > 0) { notRead(line, `${name}: declared inside a block, so it is not a top-level variable`); unsettles(null); return; }
      const why = cut ? 'the file ends inside this declaration' : raw === '' ? 'declared with an empty value'
        : raw.length > MAX_VALUE ? `a value over ${MAX_VALUE} characters is not read as a token`
        : !variable && lang === 'scss' && raw.includes('#{') ? 'interpolation in the value needs the preprocessor'
        : !variable && lang === 'less' && /@\{|@[A-Za-z_-]|~["']/.test(raw) ? 'a Less variable in the value needs the preprocessor' : null;
      if (why) notRead(line, `${name}: ${why}`);
      for (const s of variable ? [{ scope: 'top level', kind: 'light' }] : scopesOf(stack)) {
        found.add({ name, syntax: variable ? lang : 'css', file, line, scope: s.scope, kind: s.kind, ...(s.cut ? { cut: true } : {}), ...(why ? { unread: why } : { raw }) });
      }
    },
  });
}

// ---------------------------------------------------------------- DTCG token files

// What JSON.parse does not give back, in one pass over a text it has already accepted. `lines`:
// the line of every key that can be part of a token's name, by its path. `twice`: the line on
// which a key is written a second time in one object, by the path of the name that is in doubt
// (the key itself, or the token or group that holds it when the key starts with $ or sits inside
// a $value). A path whose name is over MAX_NAME is not kept in either: the walk sets such a name
// aside without its line, so what is kept grows with the text and not with text times depth.
const pathKey = (at) => JSON.stringify(at);
function jsonKeyLines(text) {
  const lines = new Map();
  const twice = new Map();
  const stack = [];
  let line = 1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') line += 1;
    else if (ch === '"') {
      let k = i + 1;
      while (k < text.length && text[k] !== '"') k += text[k] === '\\' ? 2 : 1;
      const top = stack[stack.length - 1];
      if (top?.object && top.wantsKey) {
        let c = k + 1;
        while (c < text.length && /\s/.test(text[c])) c += 1;
        if (text[c] === ':') {
          top.key = JSON.parse(text.slice(i, k + 1)); top.wantsKey = false;
          const again = top.seen.has(top.key);
          top.seen.add(top.key);
          const path = [];
          let length = -1;
          let plain = true;
          for (const f of stack) {
            if (!f.object) continue;
            if (f.key.startsWith('$')) { plain = false; break; }
            path.push(f.key); length += f.key.length + 1;
            if (length > MAX_NAME) break;
          }
          if (length <= MAX_NAME) {
            if (plain) lines.set(pathKey(path), line);
            if (again && !twice.has(pathKey(path))) twice.set(pathKey(path), line);
          }
        }
      }
      i = k;
    } else if (ch === '{') stack.push({ object: true, key: null, wantsKey: true, seen: new Set() });
    else if (ch === '[') stack.push({ object: false });
    else if (ch === '}' || ch === ']') stack.pop();
    else if (ch === ',' && stack[stack.length - 1]?.object) stack[stack.length - 1].wantsKey = true;
  }
  return { lines, twice };
}

// The line on which a JSON text opens more than `max` brackets inside one another, or 0. One pass
// that keeps nothing and calls nothing, so it runs before anything that follows the nesting.
function nestsOver(text, max) {
  let depth = 0;
  let line = 1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') line += 1;
    else if (ch === '"') { for (i += 1; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i += 1; }
    else if (ch === '{' || ch === '[') { depth += 1; if (depth > max) return line; }
    else if (ch === '}' || ch === ']') depth -= 1;
  }
  return 0;
}

function readTokenFile(text, file, found) {
  // the top level and MAX_DEPTH names under it; what a $value holds is nesting like any other
  const deepAt = nestsOver(text, MAX_DEPTH + 1);
  if (deepAt) { found.deep(file, deepAt); return; }
  let data;
  try { data = JSON.parse(text); } catch { found.notRead.push({ file, what: 'could not be parsed as JSON' }); return; }
  if (!isObj(data)) { found.notRead.push({ file, what: 'not a token file: the top level is not an object' }); return; }
  const { lines, twice } = jsonKeyLines(text);
  for (const [at, line] of twice) found.notRead.push({ file, line, what: `${JSON.parse(at).join('.') || 'the top level'}: a key is written twice here, and JSON keeps one of the two: what the other held is not seen, so nothing under this name is taken` });
  let values = 0;
  // `segs` is the path so far, or the head of a name already over MAX_NAME: then nothing under it
  // has a name that is read, and no path is built for it. `doubt` is the line of a key written twice above.
  const visit = (node, segs, inherited, doubt) => {
    const type = typeof node.$type === 'string' ? node.$type : inherited;
    const under = typeof segs === 'string' ? null : segs.join('.');
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith('$') || !isObj(child)) continue;
      const tooLong = under === null || under.length + key.length + (under ? 1 : 0) > MAX_NAME;
      if (tooLong) {
        const shown = under === null ? segs : head(`${under}${under ? '.' : ''}${key.slice(0, MAX_NAME)}`);
        if (!('$value' in child)) { visit(child, shown, type, doubt); continue; }
        values += 1;
        found.notRead.push({ file, what: `${shown}: a name over ${MAX_NAME} characters is not read` });
        continue;
      }
      const at = [...segs, key];
      const line = lines.get(pathKey(at)) ?? 1;
      const twiceAt = doubt ?? twice.get(pathKey(at));
      if (!('$value' in child)) { visit(child, at, type, twiceAt); continue; }
      values += 1;
      const name = at.join('.');
      const v = child.$value;
      const raw = typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v)
        : isObj(v) && typeof v.value === 'number' && typeof v.unit === 'string' ? `${v.value}${v.unit}` : null;
      const ownType = typeof child.$type === 'string' ? child.$type : type;
      const why = twiceAt ? `a key of its path is written twice in the file (line ${twiceAt})` : raw === null ? `a composite $value${ownType ? ` of type ${ownType}` : ''} is not read` : raw === '' ? 'declared with an empty value'
        : raw.length > MAX_VALUE ? `a value over ${MAX_VALUE} characters is not read as a token` : null;
      if (why && !twiceAt) found.notRead.push({ file, line, what: `${name}: ${why}` });
      // A scheme only where the engine writes one: color.<light|dark>.<slot>.
      const scheme = at.length >= 3 && FAMILY_OF.get(at[0].toLowerCase()) === 'color' && /^(?:light|dark)$/i.test(at[1]) ? at[1].toLowerCase() : null;
      found.add({ name, syntax: 'dtcg', file, line, scope: segs.join('.') || 'top level', kind: scheme ?? 'light', segs: at, schemed: scheme !== null, ...(why ? { unread: why } : { raw }) });
    }
  };
  visit(data, [], undefined, twice.get(pathKey([])));
  if (values === 0) found.notRead.push({ file, what: 'no $value in it: not in the Design Tokens Community Group shape (an older `value` key is not read)' });
}

// ---------------------------------------------------------------- references

// Every var(--name[, fallback]) of a value outside its quoted strings, with where it starts and
// ends. A var() inside a fallback belongs to the fallback. `glued` when it is written against
// other characters, which CSS does not join into one token.
function varsIn(value) {
  const out = [];
  let quote = null;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (quote) { if (ch === '\\') i += 1; else if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if ((ch !== 'v' && ch !== 'V') || value.slice(i, i + 4).toLowerCase() !== 'var(') continue;
    let depth = 1; let k = i + 4;
    for (; k < value.length && depth > 0; k++) { if (value[k] === '(') depth += 1; else if (value[k] === ')') depth -= 1; }
    if (depth > 0) return out;   // never closed: what is left is text, and no family takes it
    const [name, ...rest] = splitTop(value.slice(i + 4, k - 1), ',');
    const glued = !/^$|[\s(,/]/.test(value[i - 1] ?? '') || !/^$|[\s),/]/.test(value[k] ?? '');
    out.push({ name, fallback: rest.length ? rest.join(', ') : undefined, start: i, end: k, glued });
    i = k - 1;
  }
  return out;
}
function refsOf(e, value) {
  if (e.syntax === 'scss' && /^\$[A-Za-z0-9_-]+$/.test(value)) return [{ name: value, start: 0, end: value.length }];
  if (e.syntax === 'less' && /^@[A-Za-z0-9_-]+$/.test(value)) return [{ name: value, start: 0, end: value.length }];
  if (e.syntax === 'dtcg') { const m = /^\{([^{}]+)\}$/.exec(value); return m ? [{ name: m[1].trim(), start: 0, end: value.length }] : []; }
  return e.syntax === 'css' ? varsIn(value) : [];
}

// One name in one scheme is one group of declarations, wherever they are written. SCSS reads `-`
// and `_` in a name as the same character; a token path is the same in every file.
const groupKey = (syntax, kind, name) => (syntax === 'css' ? `css ${kind} ${name}` : syntax === 'scss' ? `scss ${name.replace(/_/g, '-')}` : `${syntax} ${name}`);

function resolveAll(entries) {
  const groups = new Map();
  const elsewhere = new Map();   // a custom property declared only in a scope a lock does not hold
  for (const e of entries) {
    if (!ROOT_KINDS.has(e.kind)) { if (!elsewhere.has(e.name)) elsewhere.set(e.name, e.scope); e.res = { status: 'scope' }; continue; }
    const k = groupKey(e.syntax, e.kind, e.name);
    if (!groups.has(k)) groups.set(k, { entries: [], state: null });
    e.group = groups.get(k); e.group.entries.push(e);
    if (e.unread) { e.res = { status: 'not-read' }; continue; }
    const literal = e.raw.replace(FLAGS, '').trim();
    const refs = refsOf(e, literal);
    if (refs.length > MAX_REFERENCES) e.res = { status: 'unresolved', problems: [{ reference: refs[0].name, reason: `one of ${refs.length} references in this value: more than ${MAX_REFERENCES} are not followed` }] };
    else if (refs.length === 0) e.res = { status: 'resolved', value: literal, tier: 'measured', dark: null };
    else e.wait = { literal, refs };
  }
  // What a reference means from where it is written. A dark declaration reads the dark group of
  // the name, and the light one where dark has none; everything else reads its own.
  const lookup = (e, ref) => {
    if (e.syntax !== 'css') return { group: groups.get(groupKey(e.syntax, 'light', ref.name)) };
    const dark = groups.get(groupKey('css', 'dark', ref.name));
    const light = groups.get(groupKey('css', 'light', ref.name));
    return e.kind === 'dark' ? (dark ? { group: dark } : { group: light, viaLight: true }) : { group: light, darkAgain: Boolean(dark) };
  };
  const places = (list) => list.slice(0, 3).map((c) => `${c.file}:${c.line}`).join(', ') + (list.length > 3 ? `, and ${list.length - 3} more` : '');
  const settle = (g) => {
    if (g.state || g.entries.some((e) => !e.res)) return;
    const bad = g.entries.find((e) => e.res.status !== 'resolved');
    const values = new Set(g.entries.map((e) => e.res.value));
    if (bad) g.state = { ok: false, reason: bad.res.status === 'not-read' ? `has a declaration that was not read (${bad.file}:${bad.line})` : `has a declaration that is itself unresolved (${bad.file}:${bad.line})` };
    else if (values.size > 1) g.state = { ok: false, reason: `declared ${g.entries.length} times with different values (${places(g.entries)})` };
    else g.state = { ok: true, value: g.entries[0].res.value, dark: g.entries.find((e) => e.res.dark)?.res.dark ?? null, first: g.entries[0], count: g.entries.length };
  };
  const finish = (e) => {
    const { literal, refs } = e.wait;
    const problems = []; const chain = []; let dark = null;
    for (const ref of refs) {
      const problem = (reason) => problems.push({ reference: ref.name, reason, ...(ref.fallback === undefined ? {} : { fallback: ref.fallback }) });
      if (ref.glued) { problem('is written against other characters: CSS does not join a variable to the text beside it'); continue; }
      const { group, viaLight, darkAgain } = lookup(e, ref);
      if (!group) { problem(e.syntax === 'css' && elsewhere.has(ref.name) ? `declared only in a scope a root does not inherit from (${elsewhere.get(ref.name)})` : 'not declared in the tree'); continue; }
      if (!group.state.ok) { problem(group.state.reason); continue; }
      if (viaLight && group.state.dark) { problem(`is read through a light declaration that refers to ${group.state.dark}, which the dark scheme declares again: the value depends on which element carries the dark scope, and the text does not say`); continue; }
      ref.value = group.state.value;
      dark ??= darkAgain ? ref.name : group.state.dark;
      chain.push({ ...where(group.state.first), ...(group.state.count > 1 ? { declarations: group.state.count } : {}) });
    }
    let value = literal;
    if (problems.length === 0) for (const ref of [...refs].reverse()) value = value.slice(0, ref.start) + ref.value + value.slice(ref.end);
    if (problems.length === 0 && value.length > MAX_VALUE) problems.push({ reference: refs[0].name, reason: `the value with its references filled in is over ${MAX_VALUE} characters` });
    e.res = problems.length > 0 ? { status: 'unresolved', problems } : { status: 'resolved', value, tier: 'derived', chain, dark };
  };

  // Pass k settles what is k references away from a literal, so the bound does not depend on
  // the order of the lines: a group changes only after every entry of the pass has been read.
  for (const g of groups.values()) settle(g);
  let waiting = entries.filter((e) => e.wait);
  for (let hop = 1; hop <= MAX_HOPS && waiting.length > 0; hop++) {
    const ready = waiting.filter((e) => e.wait.refs.every((r) => { const g = lookup(e, r).group; return !g || g.state; }));
    for (const e of ready) finish(e);
    for (const e of ready) settle(e.group);
    waiting = waiting.filter((e) => !e.res);
  }

  // What is left is in a cycle, behind one, or deeper than MAX_HOPS. Follow one open reference
  // from group to group: coming back to a group of the same walk is a cycle.
  const cycles = [];
  const open = (e) => e.wait.refs.map((r) => lookup(e, r)).find((l) => l.group && !l.group.state);
  const link = new Map();   // an unsettled group -> the first entry that keeps it waiting on another group
  for (const e of waiting) if (!link.has(e.group) && open(e)) link.set(e.group, e);
  const walked = new Map();
  for (const start of link.keys()) {
    const trail = { groups: [], verdict: 'deep' };
    let g = start;
    while (link.has(g) && !walked.has(g)) { walked.set(g, trail); trail.groups.push(g); g = open(link.get(g)).group; }
    if (walked.get(g) === trail) {
      trail.verdict = 'cycle';
      const loop = trail.groups.slice(trail.groups.indexOf(g)).map((x) => link.get(x));
      for (const m of loop) m.inCycle = true;
      const first = loop.reduce((a, b) => (byText(a.file, b.file) || a.line - b.line || byText(a.name, b.name)) <= 0 ? a : b);
      cycles.push([...loop.slice(loop.indexOf(first)), ...loop.slice(0, loop.indexOf(first))].map(where));
    } else if (walked.has(g)) trail.verdict = walked.get(g).verdict;
  }
  const tooDeep = `the chain of references is over ${MAX_HOPS} deep and is not followed`;
  for (const e of waiting) {
    const o = open(e);
    const ref = e.wait.refs.find((r) => lookup(e, r).group === o?.group) ?? e.wait.refs[0];
    e.res = { status: e.inCycle ? 'cycle' : 'unresolved', problems: [{ reference: ref.name, reason: !o ? tooDeep : walked.get(o.group)?.verdict === 'cycle' ? 'points at a cycle' : tooDeep }] };
  }
  return cycles.sort((a, b) => byText(a[0].file, b[0].file) || a[0].line - b[0].line);
}

// ---------------------------------------------------------------- value grammars

const NUM = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)`;
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const COLOR_FN = /^(rgba?|hsla?|lab|lch|oklab|oklch|color)\(([^()]*)\)$/i;
const COMPONENT = new RegExp(`^(?:${NUM}%?|none)$`, 'i');
const HUE = new RegExp(`^(?:${NUM}(?:deg|grad|rad|turn)?|none)$`, 'i');
const COLOR_SPACES = new Set(['srgb', 'srgb-linear', 'display-p3', 'a98-rgb', 'prophoto-rgb', 'rec2020', 'xyz', 'xyz-d50', 'xyz-d65']);
// One colour in a notation capture-figma takes, and nothing else: a hex, or one colour function
// whose arguments are three components and at most one alpha.
function isColor(v) {
  if (HEX.test(v)) return true;
  const m = COLOR_FN.exec(v);
  if (!m) return false;
  const fn = m[1].toLowerCase().replace(/^(rgb|hsl)a$/, '$1');
  let parts;
  if (m[2].includes(',')) {   // the comma form, which only rgb() and hsl() have
    if (fn !== 'rgb' && fn !== 'hsl') return false;
    parts = m[2].split(',').map((p) => p.trim());
    if (parts.length !== 3 && parts.length !== 4) return false;
    if (parts.some((p) => /^none$/i.test(p))) return false;
  } else {
    const [main, alpha, ...more] = m[2].split('/');
    parts = main.trim().split(/\s+/);
    if (fn === 'color' && !COLOR_SPACES.has((parts.shift() ?? '').toLowerCase())) return false;
    if (more.length > 0 || parts.length !== 3) return false;
    if (alpha !== undefined) parts.push(alpha.trim());
  }
  const hueAt = fn === 'hsl' ? 0 : fn === 'lch' || fn === 'oklch' ? 2 : -1;
  return parts.every((p, i) => (i === hueAt ? HUE : COMPONENT).test(p));
}

const PX = new RegExp(`^(?:0|\\d*\\.?\\d+px)$`, 'i');
const WHOLE_PX = /^(?:0|\d+px)$/i;
const SHADOW_LENGTH = new RegExp(`^(?:0|${NUM}px)$`, 'i');
// A box-shadow this reader can state: `none`, or layers of [inset] 2 to 4 lengths and at most one colour.
function isShadow(v) {
  if (/^none$/i.test(v)) return true;
  return splitTop(v, ',').every((layer) => {
    const words = splitTop(layer, ' ').filter(Boolean);
    if (/^inset$/i.test(words[0] ?? '')) words.shift(); else if (/^inset$/i.test(words[words.length - 1] ?? '')) words.pop();
    if (words.length > 0 && isColor(words[0])) words.shift(); else if (words.length > 0 && isColor(words[words.length - 1])) words.pop();
    return words.length >= 2 && words.length <= 4 && words.every((w) => SHADOW_LENGTH.test(w));
  });
}

// capture-figma.mjs's isCssEasing, argument by argument (that script runs on import, so the rule
// is written twice; the round-trip tests hold the two in step).
const EASING_KEYWORDS = new Set(['ease', 'ease-in', 'ease-out', 'ease-in-out', 'linear', 'step-start', 'step-end']);
const STEP_POSITIONS = new Set(['jump-start', 'jump-end', 'jump-none', 'jump-both', 'start', 'end']);
const CSS_NUM = new RegExp(`^${NUM}$`);
const CSS_PCT = new RegExp(`^${NUM}%$`);
function isEasing(v) {
  if (EASING_KEYWORDS.has(v.toLowerCase())) return true;
  const fn = /^(cubic-bezier|linear|steps)\(([^()\r\n;{}]*)\)$/i.exec(v);
  if (!fn) return false;
  const args = fn[2].split(',').map((a) => a.trim());
  const kind = fn[1].toLowerCase();
  if (kind === 'cubic-bezier') return args.length === 4 && args.every((a) => CSS_NUM.test(a)) && [args[0], args[2]].every((x) => Number(x) >= 0 && Number(x) <= 1);
  if (kind === 'steps') {
    if (args.length > 2 || !/^\d+$/.test(args[0])) return false;
    const pos = (args[1] ?? 'end').toLowerCase();
    return STEP_POSITIONS.has(pos) && Number(args[0]) >= (pos === 'jump-none' ? 2 : 1);
  }
  return args.every((stop) => {
    const parts = stop.split(/[ \t]+/);
    const nums = parts.filter((p) => CSS_NUM.test(p)).length;
    const pcts = parts.filter((p) => CSS_PCT.test(p)).length;
    return nums === 1 && pcts <= 2 && nums + pcts === parts.length;
  });
}

const DURATION = /^\d*\.?\d+(?:ms|s)$/i;
const GENERIC_FAMILIES = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'emoji', 'math', 'fangsong']);
const CSS_WIDE = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer', 'default']);
// Why a value is not one font family that capture-figma writes back as the same family, or null.
// capture-figma drops the outer quotes and quotes the name again only when it needs them.
function notOneFamily(v) {
  const quoted = /^(["'])([^"'\\;{}<>()/\u0000-\u001f\u007f]+)\1$/.exec(v);
  if (quoted) {
    const word = quoted[2].toLowerCase();
    return GENERIC_FAMILIES.has(word) || CSS_WIDE.has(word) ? `a quoted "${quoted[2]}" would be written back without its quotes, as the keyword` : null;
  }
  if (/^[A-Za-z_][\w-]*(?: [A-Za-z_][\w-]*)*$/.test(v)) return CSS_WIDE.has(v.toLowerCase()) ? `"${v}" is a keyword, not a family` : null;
  return v.includes(',') ? 'a font stack: a lock role holds one family, and capture-figma would write the stack back as one quoted name' : `"${head(v)}" is not one family name (a quoted string or plain words)`;
}

// ---------------------------------------------------------------- name -> family

const NOT_PX = (v) => `"${head(v)}" is not a px value: a lock holds px, and rem or em is not converted without the root font size`;
const no = (reason) => ({ why: 'unclassified', reason });

// The variableDefs key a resolved declaration reaches, or why it reaches none.
function classify(e) {
  const v = e.res.value;
  const said = (reason) => no(e.syntax === 'scss' || e.syntax === 'less' ? `${reason} (a preprocessor expression is not evaluated)` : reason);
  if (/[\u0000-\u001f\u007f]/.test(v)) return no('the value holds a control character or a line break');
  let word; let rest; let whole;
  if (e.syntax === 'dtcg') {
    const segs = e.schemed ? e.segs.slice(2) : e.segs;
    if (segs.some((s) => /^(?:light|dark)$/i.test(s))) return no('a "light" or "dark" segment in the path may be a scheme or a shade: a scheme is read only as color.light.<slot> and color.dark.<slot>');
    word = FAMILY_OF.has(e.segs[0].toLowerCase()) ? e.segs[0].toLowerCase() : null;
    rest = (e.schemed ? segs : word ? segs.slice(1) : segs).join('-');
    whole = segs.join('-');
  } else {
    whole = e.name.replace(/^(?:--|\$|@)/, '');
    const lower = whole.toLowerCase();
    word = FAMILY_WORDS.find((w) => lower === w || lower.startsWith(`${w}-`) || lower.startsWith(`${w}_`)) ?? null;
    rest = word ? whole.slice(word.length + 1) : whole;
  }
  const family = word ? FAMILY_OF.get(word) : null;
  if (isColor(v)) {
    const slot = kebab(family === 'color' ? rest : whole);
    if (!slot || slot === 'light' || slot === 'dark') return no('the slot name left is empty or a scheme word (light, dark), which capture-figma reads as the scheme');
    return { key: `color/${e.kind}/${slot}` };
  }
  if (family === 'color') return said(`"${head(v)}" is not one colour this reader takes (#hex, or one rgb(), hsl(), lab(), lch(), oklab(), oklch() or color() of numbers); a named colour and a bare channel list are not`);
  if (!family) return said('the name fits no family of a lock and the value is not a colour');
  if (e.kind === 'dark') return { why: 'scope', reason: `declared in a dark scope (${e.scope}): a lock holds colours per scheme and every other family once` };
  const slot = kebab(rest);
  const needsSlot = () => no(`no slot name is left after "${word}"`);
  switch (family) {
    // A scale has no slots: the key keeps the whole name, so two names are never one key.
    case 'spacing': return WHOLE_PX.test(v) ? { key: `spacing/${kebab(whole)}` } : PX.test(v) ? no(`"${v}" is a part of a px: the engine names a spacing step by its px, and that name would not be a valid one`) : said(NOT_PX(v));
    case 'blur': return PX.test(v) ? { key: `blur/${kebab(whole)}` } : said(NOT_PX(v));
    case 'opacity': return /^(?:0|1|0?\.\d+|1\.0+)$/.test(v) || (/^\d*\.?\d+%$/.test(v) && parseFloat(v) <= 100) ? { key: `opacity/${kebab(whole)}` } : said(`"${head(v)}" is not an opacity (0 to 1, or 0% to 100%; a bare number over 1 has no unit to say what it is)`);
    case 'radius': return !slot ? needsSlot() : PX.test(v) ? { key: `radius/${slot}` } : said(NOT_PX(v));
    case 'breakpoint': return !slot ? needsSlot() : PX.test(v) && parseFloat(v) > 0 ? { key: `breakpoint/${slot}` } : said(NOT_PX(v));
    case 'elevation': return isShadow(v) ? { key: `elevation/${slot || 'default'}` } : said(`"${head(v)}" is not a shadow this reader can state: none, or layers of [inset], 2 to 4 lengths (0 or px) and at most one colour`);
    case 'zindex': return !slot ? needsSlot() : /^-?\d+$/.test(v) ? { key: `z-index/${slot}` } : said(`"${head(v)}" is not a whole number`);
    case 'duration': return !slot ? needsSlot() : DURATION.test(v) ? { key: `duration/${slot}` } : said(`"${head(v)}" is not a time with its unit (150ms, 0.15s)`);
    case 'easing': return !slot ? needsSlot() : isEasing(v) ? { key: `easing/${slot}` } : said(`"${head(v)}" is not a CSS easing (a keyword, cubic-bezier(), steps() or linear())`);
    case 'motion': {   // one lock address, one key: a duration is "duration/<slot>" however its name says it
      const m = /^(ease|easing|duration)[-_](.+)$/i.exec(rest);
      const named = m ? (m[1].toLowerCase() === 'duration' ? 'duration' : 'easing') : null;
      const mSlot = kebab(m ? m[2] : rest);
      if (!mSlot) return needsSlot();
      if (named !== 'easing' && DURATION.test(v)) return { key: `duration/${mSlot}` };
      if (named !== 'duration' && isEasing(v) && (named || /\(/.test(v))) return { key: `easing/${mSlot}` };
      return said(`"${head(v)}" under "motion" is neither a time with its unit nor an easing${named ? '' : ' function'}`);
    }
    default: {   // typography: a role and one of its five properties, as the engine's own tokens.css names them
      const lower = rest.toLowerCase().replace(/_/g, '-');
      const prop = TYPE_PROPS.find((p) => lower.endsWith(`-${p}`));
      const role = prop ? kebab(lower.slice(0, -prop.length - 1)) : '';
      if (!prop || !role) return no('typography in a lock is a role (family, size, weight and line-height under one name): this name states no role and property');
      const bad = prop === 'family' ? notOneFamily(v)
        : prop === 'size' ? (/^\d*\.?\d+px$/i.test(v) ? null : NOT_PX(v))
        : prop === 'weight' ? (/^(?:[1-9]\d{0,2}|1000|normal|bold)$/i.test(v) ? null : `"${head(v)}" is not a weight a lock holds (a number from 1 to 1000, normal or bold)`)
        : prop === 'line-height' ? (/^\d*\.?\d+%?$/.test(v) ? null : `"${head(v)}" is not a line-height a lock holds (a number or a percentage)`)
        : /^(?:0|-?\d*\.?\d+(?:em|%))$/i.test(v) ? null : `"${head(v)}" is not a letter-spacing a lock holds (em or %, with the unit)`;
      return bad ? said(bad) : { key: `typography/${role}/${prop}` };
    }
  }
}

// ---------------------------------------------------------------- main

function main() {
  const args = parseArgs(process.argv.slice(2));
  const rootGiven = path.resolve(args.root);
  let root;
  try { root = realpathSync(rootGiven); } catch (err) { fail(`cannot read the root ${rootGiven} (${err.code ?? err.message})`); }
  if (!lstatSync(root).isDirectory()) fail(`the root ${rootGiven} is not a folder`);
  const outPath = outTarget(args.out, root);

  const tree = walk(root, args.maxFiles);
  const found = { entries: [], notRead: [], presentNotRead: [], tooDeep: [], full: null };
  found.add = (e) => { if (found.entries.length >= MAX_DECLARATIONS) found.full ??= { file: e.file, line: e.line }; else found.entries.push(e); return true; };
  found.deep = (file, line) => { if (found.tooDeep[found.tooDeep.length - 1]?.file !== file) found.tooDeep.push({ file, line }); };   // once a file
  const overSize = [];
  const notSearched = [];
  let filesRead = 0;
  for (const f of tree.files) {
    if (found.full) break;
    const text = () => {
      try { const t = readFileSync(f.abs, 'utf8'); return (t.charCodeAt(0) === 0xFEFF ? t.slice(1) : t).replace(/\r\n?/g, '\n'); } catch { tree.unreadable.push(f.rel); return null; }
    };
    const lang = /\.(css|scss|less)$/.exec(f.name)?.[1];
    if (f.name.endsWith('.min.css')) found.notRead.push({ file: f.rel, what: 'minified file' });
    else if (f.name.endsWith('.sass')) found.notRead.push({ file: f.rel, what: 'indented Sass syntax' });
    else if (lang || f.name.endsWith('.tokens.json')) {
      if (f.size > args.maxBytes) { overSize.push(f.rel); found.notRead.push({ file: f.rel, what: `over the size limit (${f.size} bytes, --max-bytes ${args.maxBytes})` }); continue; }
      const src = text();
      if (src === null) continue;
      filesRead += 1;
      if (lang) readStylesheet(src, lang, f.rel, found); else readTokenFile(src, f.rel, found);
    } else if (TOKEN_LIKE.test(f.name)) found.presentNotRead.push({ file: f.rel, what: 'named like a token file: only *.tokens.json is read' });
    else if (SCRIPT_EXT.test(f.name) || PAGE_EXT.test(f.name)) {
      const script = SCRIPT_EXT.test(f.name);
      if (script && CONFIG_NAME.test(f.name)) { found.presentNotRead.push({ file: f.rel, what: 'theme config by its name' }); continue; }
      if (f.size > args.maxBytes) { notSearched.push(f.rel); continue; }
      const src = text();
      if (src === null) continue;
      if (script) {
        const m = THEME_CALL.exec(src);
        if (m) found.presentNotRead.push({ file: f.rel, line: src.slice(0, m.index).split('\n').length, what: `${m[1]}() call` });
        continue;
      }
      const lower = src.toLowerCase();
      for (let at = lower.indexOf('<style'); at !== -1;) {   // block by block, each character once
        const close = lower.indexOf('</style', at);
        const end = close === -1 ? src.length : close;
        if (/(?:^|[\s;{])--[A-Za-z0-9_-]+\s*:/.test(src.slice(at, end).replace(/^[^>]*>/, ''))) {
          found.notRead.push({ file: f.rel, line: src.slice(0, at).split('\n').length, what: 'custom properties inside a <style> block are not read: only .css, .scss, .less and *.tokens.json files are' });
          break;
        }
        at = close === -1 ? -1 : lower.indexOf('<style', end);
      }
    }
  }

  const entries = found.entries.sort((a, b) => byText(a.file, b.file) || a.line - b.line || byText(a.name, b.name) || byText(a.scope, b.scope));
  const cycles = resolveAll(entries);
  for (const e of entries) if (e.res.status === 'resolved') e.map = classify(e);

  // One key, one value. Two declarations that reach a key with different values are a conflict.
  const byKey = new Map();
  for (const e of entries) if (e.map?.key) { if (!byKey.has(e.map.key)) byKey.set(e.map.key, []); byKey.get(e.map.key).push(e); }
  const variableDefs = {};
  const conflicts = [];
  const drop = (key, reason, why = 'unclassified') => { delete variableDefs[key]; for (const e of byKey.get(key)) if (e.map.key) e.map = { why, reason }; };
  for (const key of [...byKey.keys()].sort()) {
    const group = byKey.get(key);
    if (new Set(group.map((e) => e.res.value)).size === 1) { variableDefs[key] = group[0].res.value; continue; }
    conflicts.push({ key, declarations: group.map((e) => ({ ...where(e), value: e.res.value })) });
    for (const e of group) e.map = { why: 'conflict', reason: `${group.length} declarations reach ${key} with different values` };
  }
  // One name, one value: a name with a declaration that was not read, is unresolved, or gives
  // another value (which may fit another family, or none) is not settled, and its key is not carried.
  for (const e of entries) {
    if (e.map?.key && !e.group.state.ok) drop(e.map.key, `${e.name} ${e.group.state.reason}: the name is not settled, so no declaration of it is carried`, 'not-settled');
  }
  // A lock holds a typography role whole or not at all; capture-figma drops one that is not.
  const roles = new Map();
  for (const key of Object.keys(variableDefs)) {
    const m = /^typography\/([^/]+)\/(.+)$/.exec(key);
    if (m) { if (!roles.has(m[1])) roles.set(m[1], []); roles.get(m[1]).push(m[2]); }
  }
  for (const [role, props] of roles) {
    const missing = ROLE_NEEDS.filter((p) => !props.includes(p));
    if (missing.length > 0) for (const p of props) drop(`typography/${role}/${p}`, `the role "${role}" is not whole: a lock holds a role only with its family, size, weight and line-height, and ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} not carried`);
  }
  // tokens.css names a duration --motion-<slot> and an easing --motion-ease-<slot>: capture-figma skips the duration that would be both.
  for (const key of Object.keys(variableDefs)) {
    const m = /^duration\/ease-(.+)$/.exec(key);
    if (m && `easing/${m[1]}` in variableDefs) drop(key, `this duration and the easing "${m[1]}" would be one variable in the engine's tokens.css (--motion-ease-${m[1]}); capture-figma skips the duration`);
  }

  const unresolved = [];
  const unclassified = [];
  const darkNotCarried = [];
  const outEntries = entries.map((e) => {
    const o = { name: e.name, syntax: e.syntax, file: e.file, line: e.line, scope: e.scope, scopeKind: e.kind, ...(e.unread ? {} : { raw: e.raw }), status: e.res.status };
    if (e.res.status === 'resolved') {
      o.value = e.res.value; o.tier = e.res.tier;
      if (e.res.chain) o.chain = e.res.chain;
      if (e.map.key) o.key = e.map.key; else o.notMapped = e.map;
      if (e.map.why === 'unclassified') unclassified.push({ ...where(e), value: e.res.value, reason: e.map.reason });
      // Its value in the dark scheme would differ, through a name dark declares again; say so unless dark holds that slot itself.
      const twin = e.map.key?.startsWith('color/light/') ? `color/dark/${e.map.key.slice(12)}` : null;
      if (e.map.key && e.res.dark && !(twin && twin in variableDefs)) { o.darkNotCarried = e.res.dark; darkNotCarried.push({ ...where(e), key: e.map.key, through: e.res.dark }); }
    } else if (e.res.status === 'scope') o.notMapped = { why: 'scope', reason: e.cut ? `declared under a selector over ${MAX_SCOPE} characters, which is cut here and not read as a root scope` : `declared in ${e.scope}: a lock holds light and dark, and no other scope` };
    else if (e.res.status === 'not-read') o.notMapped = { why: 'not-read', reason: e.unread };
    else {
      o.notMapped = { why: e.res.status, reason: e.res.problems.map((p) => `${p.reference} ${p.reason}`).join('; ') };
      if (e.res.status === 'unresolved') for (const p of e.res.problems) unresolved.push({ ...where(e), ...p });
    }
    return o;
  });

  const sortFiles = (list) => list.sort((a, b) => byText(a.file, b.file) || (a.line ?? 0) - (b.line ?? 0) || byText(a.what, b.what));
  const complete = !tree.stopped && !found.full && overSize.length === 0 && found.tooDeep.length === 0 && tree.unreadable.length === 0;
  const count = (status) => entries.filter((e) => e.res.status === status).length;
  const counts = {
    filesSeen: tree.filesSeen, filesRead, entries: entries.length, mapped: Object.keys(variableDefs).length,
    measured: entries.filter((e) => e.res.tier === 'measured').length, derived: entries.filter((e) => e.res.tier === 'derived').length,
    unresolved: count('unresolved'), cycles: cycles.length, conflicts: conflicts.length, notSettled: entries.filter((e) => e.map?.why === 'not-settled').length,
    unclassified: unclassified.length, otherScopes: entries.filter((e) => e.res.status === 'scope' || e.map?.why === 'scope').length,
    declarationsNotRead: count('not-read'), darkNotCarried: darkNotCarried.length,
    notRead: found.notRead.length, presentNotRead: found.presentNotRead.length,
  };
  const carried = entries.length > 0 && complete && counts.mapped > 0;
  const codeCapture = {
    reader: 'capture-code', rung: 2, complete,
    limits: {
      maxFiles: args.maxFiles, maxBytes: args.maxBytes, maxDeclarations: MAX_DECLARATIONS, maxDepth: MAX_DEPTH, maxHops: MAX_HOPS,
      maxReferences: MAX_REFERENCES, maxName: MAX_NAME, maxValue: MAX_VALUE, maxScope: MAX_SCOPE,
      walkStopped: tree.stopped, declarationsStopped: found.full, overSize, tooDeep: found.tooDeep, notSearched,
    },
    walk: { foldersSkipped: tree.foldersSkipped, symlinksNotFollowed: tree.symlinks, unreadable: tree.unreadable },
    counts, entries: outEntries, unresolved, cycles, conflicts, unclassified, darkNotCarried,
    notRead: sortFiles(found.notRead), presentNotRead: sortFiles(found.presentNotRead),
  };
  // An inconclusive read hands capture-figma nothing: without variableDefs it refuses the bundle.
  const bundle = carried ? { variableDefs, codeCapture } : { codeCapture };
  try {
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(bundle, null, 2) + '\n');
  } catch (err) { fail(`cannot write --out ${outPath} (${err.code ?? err.message})`); }

  const quoted = (list) => list.slice(0, 12).map((p) => JSON.stringify(p.file ?? p)).join(', ') + (list.length > 12 ? `, and ${list.length - 12} more` : '');
  const inconclusive = (lines) => {
    for (const l of lines) console.error(l);
    console.error(`  The bundle at ${outPath} holds what was seen and no variableDefs. (exit 6 = inconclusive, not a pass)`);
    process.exit(6);
  };
  const limits = [
    tree.stopped ? `stopped at the limit: the walk ended at --max-files ${args.maxFiles}` : null,
    found.full ? `stopped at the limit: ${MAX_DECLARATIONS} declarations were read and the next one is at ${found.full.file}:${found.full.line}` : null,
    overSize.length ? `stopped at the limit: ${overSize.length} token file(s) over --max-bytes ${args.maxBytes}: ${quoted(overSize)}` : null,
    found.tooDeep.length ? `stopped at the limit: nesting over ${MAX_DEPTH} deep is not read: ${quoted(found.tooDeep)}` : null,
    tree.unreadable.length ? `could not be opened: ${tree.unreadable.length} file(s) or folder(s): ${quoted(tree.unreadable)}` : null,
  ].filter(Boolean);
  if (entries.length === 0) {
    inconclusive([
      `capture-code: no declared token was read under ${rootGiven}: saw ${tree.filesSeen} file(s), read ${filesRead} token file(s).`,
      found.presentNotRead.length > 0 ? `  present, not read (theme configs and files named like token files): ${quoted(found.presentNotRead)}` : null,
      found.notRead.length > 0 ? `  not read: ${quoted(found.notRead)}` : null,
      ...limits.map((l) => `  ${l}`),
    ].filter(Boolean));
  }

  console.log('capture-code · declared tokens read as text (nothing in the tree was executed)');
  console.log(`  files:       ${tree.filesSeen} seen · ${filesRead} token file(s) read · ${tree.foldersSkipped.length} folder(s) and ${tree.symlinks.length} symlink(s) not entered${notSearched.length ? ` · ${notSearched.length} script(s) or page(s) over --max-bytes not searched` : ''}`);
  console.log(`  tokens:      ${counts.entries} declared · ${counts.mapped} variableDefs key(s) · ${counts.measured} measured · ${counts.derived} derived`);
  console.log(`  not carried: ${counts.unresolved} unresolved · ${counts.cycles} cycle(s) · ${counts.conflicts} conflict(s) · ${counts.notSettled} of a name that is not settled · ${counts.unclassified} unclassified · ${counts.otherScopes} in a scope a lock does not hold · ${counts.darkNotCarried} light value(s) that differ in dark`);
  console.log(`  not read:    ${counts.declarationsNotRead} declaration(s) and ${counts.notRead} item(s) in all that need a preprocessor or are out of reach · ${counts.presentNotRead} config(s) present, not read`);
  console.log(`  bundle:      ${outPath}`);
  if (!complete) inconclusive(limits.map((l) => `capture-code: ${l}.`).concat('  The bundle says complete: false.'));
  if (counts.mapped === 0) inconclusive([`capture-code: ${counts.entries} declared token(s), and none reaches a slot of a lock; codeCapture in the bundle says why for each.`]);
  const aside = counts.unresolved + counts.unclassified + counts.notSettled + conflicts.reduce((n, c) => n + c.declarations.length, 0);
  if (aside > counts.mapped) console.error(`capture-code: note: ${aside} declaration(s) were set aside (unresolved, in conflict, not settled or unclassified) against ${counts.mapped} key(s) carried; read codeCapture before trusting the lock.`);
  process.exit(0);
}

try { main(); } catch (err) {
  fail(`stopped on an error it did not expect (${err?.name ?? 'Error'}: ${String(err?.message ?? err).split('\n')[0].slice(0, 200)}); nothing can be said of the tree`);
}
