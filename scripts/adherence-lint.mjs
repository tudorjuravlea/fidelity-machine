#!/usr/bin/env node
// adherence-lint.mjs — the STATIC gate.
//
// Lints three layers, in CONTRACT.md gate order:
//   LOCK INVARIANTS   caps-enforcement · mask-budget · schema-sanity   (on the lock itself)
//   SOURCE ADHERENCE  raw-hex · css-vars · tokens-only-spacing · placeholders · em-dash ·
//                     banned-fonts · contrast · transition-all · a11y ·
//                     forbidden-substitutes · raw-motion · tabular-nums · text-wrap ·
//                     radius-arithmetic · scheme-mixing · export-artifacts ·
//                     phone-runnable · token-scales (on --src files)
//   MICROCOPY GATE    banned-jargon · disclosure-presence · ro-diacritics · button-length ·
//                     sentence-length · color-only-status · content-lock (plan §5.7 mechanical subset)
//   GATE INTEGRITY    signatures · imagery-provenance · figid-coverage · provenance ·
//                     unreadable-values                                (SECTION_GROUPS is authoritative)
//
// Forked from hue's validate.mjs (findings model, section runner style, contrast/luminance
// helpers, placeholder + em-dash logic), adapted to the design-lock.json SSOT.
//
// Usage:
//   node scripts/adherence-lint.mjs --lock <path/to/design-lock.json> [--src <dir>]
//   --src defaults to the lock's directory. Scanned extensions: .html .css .jsx .tsx .js .ts
//   Extensions are matched without regard to case. Every other file under --src is not read, and
//   one SKIP row names it by type (a type this file has never heard of included; twelve types by
//   name, the rest counted), unless it is an image, a font, a data file or a document, a module
//   script (.mjs .cjs .mts .cts: the tree's tooling) or a generated bundle (*.min.js, *.preview.html).
//   Scope: the lock's own tree; a symlinked DIRECTORY is another tree and is not entered (a symlinked file is read).
//
// Exit codes (CONTRACT.md, uniform across all scripts):
//   0 = pass (no ERROR findings; WARN/SKIP allowed)
//   1 = fidelity/lint failure — at least one ERROR; feed the findings back to the model
//   2 = setup/usage error (bad args, missing files, unparseable lock)
//
// Documented judgment calls (also flagged in the build report — do not remove silently):
//   * raw-hex: absolute white/black (#fff/#ffffff/#000/#000000) outside token scopes is a
//     WARN, not an ERROR. The golden fixture itself uses `color: #fff` for text-on-accent
//     because the lock defines no on-accent token; a strict ERROR would fail the skill's own
//     certified-good fixture. EVERY other raw hex outside :root/[data-theme] is an ERROR.
//     An rgb()/rgba()/hsl()/hsla() literal is the same colour in another notation: it is
//     converted to hex and judged the same way (rgb(255 255 255) WARNs like #fff, a translucent
//     white is an 8-digit hex and an ERROR). Two exceptions, both not a literal colour: a
//     channel read from var()/calc(), and alpha 0, which is the `transparent` keyword. In .html
//     both scans read CSS contexts only (htmlColorContexts): a hex in prose or in a non-colour
//     attribute is copy.
//     In a script file a hex is a finding wherever it stands, except in two places where its
//     position in the syntax says it is copy: the value of a text attribute, a key or a test id
//     written as one literal on a tag, and the text right after an element's opening tag or right
//     before its closing tag (jsxCopySpans). No name and no word excuses a hex: a variable named
//     `title`, a word before the hex, a fragment after a path and a private name (#add) all fire.
//     Inside a utility's arbitrary value (`text-[hsl(0_100%_50%)]`, `[color:…]`) an underscore
//     is a space, in every file type; in any other bracket group it stays an underscore.
//     A colour keyword (`navy`, the 148 CSS named colours) is the same colour again: judged by the
//     hex it paints (`white`/`black` WARN like #fff/#000), and read only where a keyword can only
//     be a colour: a paint declaration, a paint attribute whose whole value is the keyword, a
//     quoted value on a paint key in script or JSX. Never prose, a class name, an unquoted script
//     identifier (a variable) or an @supports/@media/@container condition (a question, not a
//     paint). An oklch()/oklab()/lab()/lch()/hwb()/color() literal is a raw colour this file does
//     not convert to sRGB: always an ERROR, with no nearest token named. Still unread, by name: a
//     keyword inside a CSS-in-JS template or a style string built in script, a custom property
//     whose value holds a keyword among other words, and a framework's own palette class.
//   * em-dash: "visible text" excludes <head> (title/meta are browser chrome, not page copy)
//     in addition to <style>/<script>. Entities (&mdash; &#8212; &#x2014;) are decoded first.
//     The text attributes of body tags count as copy too (alt, title, placeholder and the aria
//     text attributes: TEXT_ATTRS), since a reader sees or hears them.
//   * banned-jargon: each term is a literal substring grep, except that a hit lying wholly
//     inside a longer banned term's hit is not counted again (one word, one finding).
//   * color-only-status: "text" means a letter or a digit; a glyph alone (●, ✓) is the icon.
//   * banned-fonts: the source half reads h1-h6 and display selectors, as the lock half reads
//     the display and heading roles. system-ui is on the list (the platform face, no brand face).
//   * A <style> is CSS only where an HTML parser would read one: not inside a script's text or
//     a comment. A bare CR line ending is a line break (read as \n, offsets unchanged).
//   * text-wrap: headings of one or two words are exempt. Wrapped, they break one word per line
//     whatever text-wrap says, so the property cannot change them (the golden fixture's only
//     heading is two words and sets none).
//   * raw-motion / radius-arithmetic: with no tokens.motion / tokens.radii in the lock, each
//     reports one SKIP and enforces nothing: there is no token to name in the suggestion.
//   * phone-runnable: judges only a page that declares itself (`data-phone-runnable` on <html>),
//     and says nothing at all about any other page, not even a SKIP: a deck, a poster or a
//     fixed-width screen shown in a drawn phone frame is not a web app on a phone. On a declared
//     page the faults that are wrong on any phone are ERRORs and a missing baseline line is a WARN.
//
// Optional lock fields this file reads:
//   * lock.lint.note (string): appended to every PRINTED finding's detail as " — <note>" at
//     print time only, after add() has already recorded the finding — the findings array
//     itself stays clean for any machine consumer that reads the structured data instead of
//     the console lines. SANITIZED before printing (non-string silently ignored; Unicode
//     control/format characters — e.g. ESC, so ANSI escape sequences can't be smuggled through —
//     blanked first, then all whitespace including newlines collapsed to one space; trimmed;
//     capped at 200 chars) — a lock is an input artifact (skill-scaffold instantiates one,
//     captures come from external design systems) and must not be able to inject its own report
//     lines (e.g. a forged `RESULT: PASS …` or `[SKIP] …`) or terminal control sequences into
//     this gate's output.
//
// Machine-readable output (--json). Consumers used to regex-parse the human lines above, with
// the fix suggestion fused into the detail text. Under --json, stdout carries ONLY NDJSON, two
// line types: one {"type":"finding"} line per finding (level, section, group, file, line,
// detail, suggestion — `suggestion` is the "use this instead" text, kept out of `detail`), in
// the same SECTIONS order as the human report, then exactly one {"type":"summary"} line last
// (result, per-level counts, scanned file counts, lock/src paths, the sanitized lint note, and
// per-section counts). It is the same information as the human report, not a second verdict:
// same findings, same counts, same exit code. The lint note appears ONCE, in the summary,
// instead of being appended to every finding. --list-sections dumps the section registry with
// the levels each section can emit, read from this file's own source; --self-test proves the
// registry and the source agree and that both output forms of a golden run say the same thing.

import { readFileSync, readdirSync, existsSync, statSync, lstatSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join, dirname, resolve, relative, basename, extname, sep, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF_PATH = fileURLToPath(import.meta.url);
const SCRIPT_DIR = dirname(SELF_PATH);
const SKILL_ROOT = dirname(SCRIPT_DIR);

const SRC_EXTS = new Set(['.html', '.css', '.jsx', '.tsx', '.js', '.ts']);
const JSY_EXTS = new Set(['.jsx', '.tsx', '.js', '.ts']);
// The files under --src that are neither read nor named. Silence is this closed list; a file of
// any other type that no section reads is said so (checkUnreadSources), a type this file has
// never heard of included. An extension is matched without regard to case.
const SILENT_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.ico', '.bmp', '.svg', // images: artwork, not style a lint can hold to a token
  '.woff', '.woff2', '.ttf', '.otf', '.eot', // fonts
  '.json', '.md', '.txt', '.pdf', '.map', '.csv', '.yml', '.yaml', // data and documents
  '.mjs', '.cjs', '.mts', '.cts', // module scripts: the tools a tree carries beside its screens
]);
const UNREAD_TYPES_SHOWN = 12; // types listed in the row; the rest are counted, so the row cannot flood
const ANCHOR_HEX = new Set(['fff', 'ffffff', '000', '000000']); // WARN-only carve-out (see header)
const BANNED_DISPLAY_FONTS = [ // hue's AI-default display list, plus system-ui (owner ruling):
  // the platform UI face as a heading is the same "no brand face chosen" default
  'space grotesk', 'playfair display', 'fraunces', 'instrument serif',
  'dm serif display', 'dm serif text', 'dm serif', 'inter', 'system-ui',
];
const FONT_WARN_TEXT = 'AI-default font as display face — justified only if the actual brand uses it';
const WILL_CHANGE_ALLOWED = new Set(['auto', 'transform', 'opacity', 'filter', 'clip-path',
  '-webkit-transform', '-webkit-filter']);
const VOID_TAGS = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'area', 'base', 'col',
  'embed', 'source', 'track', 'wbr']);

// The registry, keyed by group. The groups used to live only in trailing comments on one flat
// array; --json reports a group per finding, so they are data now. SECTIONS is derived from
// this (insertion order = report order), so the two can never drift apart.
const SECTION_GROUPS = {
  'lock': ['schema-sanity', 'caps-enforcement', 'mask-budget'],
  'source': ['raw-hex', 'css-vars', 'tokens-only-spacing', 'type-scale', 'placeholders', 'em-dash',
    'banned-fonts', 'contrast', 'transition-all', 'a11y', 'forbidden-substitutes',
    // Appended after forbidden-substitutes so every pre-existing section keeps its report position.
    'raw-motion', 'tabular-nums', 'text-wrap', 'radius-arithmetic', 'scheme-mixing',
    // Appended last for the same reason: every earlier section keeps its report position.
    'export-artifacts',
    // Appended after export-artifacts, again so no earlier section moves.
    'phone-runnable',
    // And after phone-runnable.
    'token-scales'],
  'microcopy': ['banned-jargon', 'disclosure-presence', 'ro-diacritics', 'button-length',
    'sentence-length', 'color-only-status', 'content-lock'],
  // provenance sat outside the registry for a while: its findings sorted last and never reached
  // the Section summary. It is registered after figid-coverage so every pre-existing section
  // keeps its report position; the only change is provenance gaining a summary row.
  'gate-integrity': ['signatures', 'imagery-provenance', 'figid-coverage', 'provenance', 'unreadable-values'],
};
const SECTIONS = Object.values(SECTION_GROUPS).flat();
const SECTION_GROUP = new Map(Object.entries(SECTION_GROUPS).flatMap(([g, names]) => names.map((n) => [n, g])));

// ---------------------------------------------------------------- findings (hue model)

// `suggestion` (optional) is the "use this instead" half of a finding — a token, a scale
// value, a var name, a replacement word — computed per finding. It is stored apart from
// `detail` so a machine consumer gets it as its own field; the human line re-joins the two
// with " — ", which is exactly how the text was fused before, so printed output is unchanged.
// Static rule text that reads the same on every finding (e.g. "list the exact properties")
// is part of the diagnosis and stays in `detail`. A suggestion is advice for THIS finding, not
// always a drop-in value: raw-hex's "no lock token is close — derive it and add it to the
// lock…" names no token, but it is that slot's answer when the nearest-token search is empty.
//
// detail and suggestion are sanitized HERE, once, for every section — the same treatment
// lock.lint.note gets at print time (see the report block in main()), minus the length cap.
// Many details quote lock text verbatim (a bannedJargon term/replacement, a maskedRegions
// reason, a screen id), and a lock is an input artifact: a replacement containing
// "\nRESULT: PASS — …" printed a forged verdict line of its own, and an ESC byte could repaint
// the terminal. Control/format characters (\p{Cc}, \p{Cf}) are blanked first — ESC is not
// whitespace and would survive the collapse — then all whitespace, newlines included, collapses
// to one space. Sanitizing at the single entry point means no future section can forget to.
const cleanText = (s) => String(s).replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim();

// One NDJSON record. JSON.stringify leaves U+2028, U+2029 and U+0085 raw — legal inside a JSON
// string, but Unicode-aware line splitters (Python's str.splitlines, many editors and log
// tools) break lines on them, cutting one record into two unparseable halves. Escaping them
// keeps every record on one line for ANY splitter; JSON.parse reads back the same value. Paths
// (`file`, `lock`, `src`) are not run through cleanText, so they can still carry these.
const ndjson = (obj) => JSON.stringify(obj)
  .replace(/[\u2028\u2029\u0085]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
// `file` gets a narrower treatment. Two of its labels quote lock text (`screen "<id>"` in
// disclosure-presence and content-lock), so a screen id holding "\nRESULT: PASS …" could forge
// a report line the same way a detail could. But `file` is usually a real relative path, and
// eval-correction compares it to its task paths: collapsing a double space or trimming would
// make a real path stop matching. So only the characters that can break or repaint a line are
// replaced, one for one, with a space — control and format characters (\p{Cc} covers \t \n \v
// \f \r and U+0085; \p{Cf} the invisible marks) plus the Unicode line and paragraph separators
// (\p{Zl}, \p{Zp}). Ordinary spaces and runs of them survive byte for byte.
const cleanPath = (s) => String(s).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ');
const findings = [];
function add(level, section, file, detail, line, suggestion) {
  findings.push({
    level, section, file: cleanPath(file), detail: cleanText(detail), line,
    suggestion: suggestion == null ? null : (cleanText(suggestion) || null),
  });
}

// ---------------------------------------------------------------- generic helpers

const spaceFill = (s) => s.replace(/[^\n]/g, ' '); // blank text but keep line structure
const lineOf = (content, idx) => content.slice(0, Math.max(0, idx)).split('\n').length;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// "#F00"/"f00" → "ff0000" (3→6, 4→8 with alpha); lowercase; invalid length/chars → null.
function normalizeHex(v) {
  const s = String(v ?? '').trim().replace(/^#/, '').toLowerCase();
  if (!/^[0-9a-f]{3,8}$/.test(s) || s.length === 5 || s.length === 7) return null;
  if (s.length === 3 || s.length === 4) return s.split('').map((c) => c + c).join('');
  return s;
}

// sRGB → OKLab, for the perceptual distance references/color-science.md mandates ("OKLab for
// distances and mixing"). Matrices are Björn Ottosson's OKLab (https://bottosson.github.io/
// posts/oklab/) — sRGB→LMS, cube root, LMS'→Lab. Self-contained on purpose: the render/diff
// scripts have their own pixel-space color math, and this file has no reason to import it.
function srgbChannelToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function hexToOklab(hex) {
  const n = normalizeHex(hex);
  if (!n) return null;
  const [r, g, b] = [0, 2, 4].map((i) => srgbChannelToLinear(parseInt(n.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  };
}
// Euclidean distance in OKLab ("ΔE-ok"); null when either hex is unparseable.
function oklabDistance(hexA, hexB) {
  const a = hexToOklab(hexA);
  const b = hexToOklab(hexB);
  if (!a || !b) return null;
  return Math.sqrt((a.L - b.L) ** 2 + (a.a - b.a) ** 2 + (a.b - b.b) ** 2);
}

// Iterative Levenshtein edit distance (no existing helper in scripts/ — checked before adding
// this) for css-vars' "did you mean" suggestion.
function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] : 1 + Math.min(prev[j - 1], prev[j], cur[j - 1]);
    }
    prev = cur;
  }
  return prev[n];
}

function snippet(content, index, span = 40) { // hue's evidence snippet
  const raw = content.slice(Math.max(0, index - span / 2), index + span);
  return '"…' + raw.replace(/\s+/g, ' ').trim() + '…"';
}

function decodeEntities(s) {
  return s
    .replace(/&mdash;/gi, '—')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/gi, '&');
}

// Visible page text: strip <head> (title/meta are not page copy), <style>, <script>,
// comments, then all tags; decode entities; collapse whitespace.
// `fill` is what each stripped region becomes: ' ' for the collapsed text below, spaceFill for
// a line-aligned twin when a finding needs a line number. One sequence serves both, so the
// twin can never disagree with visibleHtmlText about what counts as visible.
// <head[\s>] (here and in blankNonContent): a bare <head also matched <header>. On a page with
// no </head> each <header> then scanned to the end of the file and failed — quadratic in the
// header count — and a <header> before a stray </head> would have blanked real copy.
const stripNonVisible = (html, fill) => html
  .replace(/<head[\s>][\s\S]*?<\/head>/gi, fill)
  .replace(/<title[\s\S]*?<\/title>/gi, fill)
  .replace(/<style[\s\S]*?<\/style>/gi, fill)
  .replace(/<script[\s\S]*?<\/script>/gi, fill)
  .replace(/<!--[\s\S]*?-->/g, fill)
  .replace(/<[^>]+>/g, fill);
function visibleHtmlText(html) {
  return decodeEntities(stripNonVisible(html, ' ')).replace(/\s+/g, ' ').trim().normalize('NFC');
}
// The same visible text, one entry per raw line, for findings that need a line number (f.vis
// is collapsed to one line and cannot be mapped back). Each stripped region is whitespace in
// both forms, so later strips match the same spans. decodeEntities' patterns cannot match a
// newline, so decoding line by line equals decoding the whole and splitting; a newline an
// entity decodes to (&#10;) becomes a space so entry i stays raw line i+1. Whitespace is not
// collapsed here: collapsing is the only other step to f.vis, and it keeps order, so the k-th
// occurrence of anything in f.vis is the k-th here.
const visibleLines = (html) => stripNonVisible(html, spaceFill).split('\n')
  .map((l) => decodeEntities(l).replace(/\n/g, ' '));

const stripCssComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, spaceFill);
const stripHtmlComments = (s) => s.replace(/<!--[\s\S]*?-->/g, spaceFill);
// Blank out :root / [data-theme] rule blocks — the only scopes where raw values are legal.
// Flat blocks only (token scopes carry declarations, not nested rules); a :root inside
// @media still matches because the prelude cannot cross the @media's opening brace.
// The (?<![^{}]) pin is a performance guard, not a semantic change: the prelude [^{}]*
// cannot cross a brace, so a match starting anywhere inside a brace-free run also matches
// from that run's first character — the leftmost match therefore always begins at offset 0
// or just after a brace. The pin forbids only start positions the engine could never have
// used. Without it the engine restarts the greedy prelude at every offset, which is
// O(run^2) per brace-free run and stalled 1.5 MB of markup for ~145 seconds.
const stripTokenScopes = (s) =>
  s.replace(/(?<![^{}])[^{}]*(?::root\b|\[data-theme[^\]]*\])[^{}]*\{[^{}]*\}/g, spaceFill);
const stripJsComments = (s) =>
  stripCssComments(s).replace(/(^|[^\S\n])\/\/[^\n]*/g, spaceFill); // '//' after whitespace only, so 'https://' survives

// [{ css, offset }] — offset into the original file. One forward pass, read the way an HTML parser
// reads it: a comment runs to -->, a <script> is raw text up to </script and a <style> up to
// </style>. So a "<style>" written inside a script string or a comment is text, not CSS (a
// script that builds a style string used to be linted as a stylesheet). Every search starts
// where the previous one ended, and a region that never closes runs to the end of the file and
// ends the scan, so no character is read twice: linear on any input. `scripts`, when given,
// collects the inline script bodies of the same pass ([{ js, offset }], a `src=` script skipped):
// the same regions scriptBlocks reads, without its rescan of an unclosed <script.
function styleBlocks(html, scripts = null) {
  const out = [];
  const open = /<!--|<(style|script)(?![\w-])/gi;
  const close = { comment: /-->/g, style: /<\/style>/gi, script: /<\/script[\s/>]/gi };
  let m;
  while ((m = open.exec(html))) {
    const kind = m[1] ? m[1].toLowerCase() : 'comment';
    let body = open.lastIndex;
    let srcScript = false;
    if (kind !== 'comment') {
      const gt = html.indexOf('>', body);
      if (gt === -1) break;
      srcScript = kind === 'script' && /\bsrc\s*=/i.test(html.slice(body, gt));
      body = gt + 1;
    }
    const re = close[kind];
    re.lastIndex = body;
    const c = re.exec(html);
    if (!c) break;
    if (kind === 'style') out.push({ css: html.slice(body, c.index), offset: body });
    else if (kind === 'script' && scripts && !srcScript) scripts.push({ js: html.slice(body, c.index), offset: body });
    open.lastIndex = c.index + c[0].length;
  }
  return out;
}

// [{ js, offset }] — inline <script> bodies only (a `src=` script has no local text to scan).
function scriptBlocks(html) {
  const out = [];
  const re = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) out.push({ js: m[1], offset: m.index + m[0].indexOf('>') + 1 });
  return out;
}

// ---------------------------------------------------------------- source walking

// Returns the files read, each with its extension in lower case (Page.HTML is a page). `unread`
// collects the path of every other file the walk reached whose type is not in SILENT_EXTS: what
// the lint was pointed at and did not read. A generated bundle left out by its name
// (*.preview.html, *.min.js) is neither.
function walkSourceFiles(dir, unread = []) {
  const out = [];
  const visit = (d) => {
    let entries;
    try { entries = readdirSync(d); } catch { return; }
    for (const entry of entries) {
      // skips .render/.report too; components-fixtures/ is GENERATED demo scaffolding
      // (build-component-fixture.mjs output) that reproduces reference chrome — the shipped
      // artifact is the library component source, which IS linted (CONTRACT §Fixtures).
      // dist/ holds generated distributables (standalone self-contained bundles of screens
      // that are already linted from their own sources) — same class as components-fixtures.
      if (entry.startsWith('.') || entry === 'node_modules' || entry === 'components-fixtures' || entry === 'dist') continue;
      // *.preview.html are GENERATED self-contained bundles of a screen that is already
      // linted from its own source file. Scanning them is redundant (every finding would
      // be reported twice) and pathological: the CSS/hex scanners degrade superlinearly on
      // inlined multi-hundred-KB documents, which stalled full-directory runs for minutes.
      const lower = entry.toLowerCase();
      if (lower.endsWith('.preview.html')) continue;
      const ext = extname(lower);
      const p = join(d, entry);
      // A symlinked directory is another tree (the engine runtime linked in as `kit`, a shared
      // fonts folder, a sibling capture); the lint's scope is the lock's own tree, so it is not
      // entered. A symlinked FILE is still read (statSync below), so a linked source keeps coverage.
      let st;
      try { if (lstatSync(p).isSymbolicLink() && statSync(p).isDirectory()) continue; st = statSync(p); } catch { continue; }
      if (st.isDirectory()) visit(p);
      else if (lower.endsWith('.min.js')) continue;
      else if (SRC_EXTS.has(ext)) {
        // A bare CR is a line break to HTML, CSS and JS alike, but every line count here splits
        // on \n: a CR-only file read as one line and put every finding on line 1. Each lone \r
        // becomes \n, one character for one, so every offset is unchanged and CRLF is untouched.
        out.push({ abs: p, ext, content: readFileSync(p, 'utf8').replace(/\r(?!\n)/g, '\n') });
      } else if (!SILENT_EXTS.has(ext)) unread.push(p);
    }
  };
  visit(dir);
  return out;
}

// Returns f => true when a scanned file is a derived asset rather than screen source, for the
// checks that only judge screen source (imagery-provenance, signatures). The derived folder is
// the LOCK's assets/ (CONTRACT layout: <lock dir>/assets/tokens.css and siblings, derived from
// the lock), so that one folder is excluded and nothing else. It is anchored on the lock, not on
// --src: the two differ whenever --src is wider than the lock's directory (eval-correction lints
// a skill root holding captures/<name>/design-lock.json), and anchoring on --src would both miss
// the real derived folder there and exclude some unrelated assets/ that merely sits at the top
// of --src. Any other folder called assets (screens/assets/, src/assets/) has no such meaning
// and stays screen source: excluding it would let a file dodge both checks by its folder name,
// turning a FAIL into a PASS. Failing closed is the safe side of that ambiguity.
// One exception wins over the folder: a file some lock screens[].url resolves to (render.mjs's
// resolution: file:// as given, http(s) never local, anything else relative to the lock's
// directory) is the screen the gate renders, so it is screen source wherever it sits. A
// relative url is entered twice: as given (render.mjs encodes '#'/'?' into the file name, so
// that literal file is what it loads) and with any ?query/#fragment cut off (the file the
// author meant). Extra entries only widen screen source, so the double entry can only fail
// closed. A file:// url needs neither: fileURLToPath already drops query and fragment.
// Containment is relative() from the anchor, never a [\\/] class: on POSIX a backslash is a
// legal filename character, so "weird\assets\x.html" is one file, not a file under assets/. On
// Windows relative() returns '\'-joined paths (it normalizes '/'), so the '..' + sep test is
// right there too.
// --src pointed AT the lock's assets folder (or inside it) leaves nothing to treat as screen
// source: every file is a derived asset, so imagery-provenance has nothing to judge and
// signatures takes its existing "no generated screen source under --src yet" SKIP — which is
// then the truth, not a dodge.
// A declared screens[].url may carry a `?query` or `#hash` (render.mjs keeps it on the navigation and
// ignores it for path checks). Every check here that resolves a url as a FILE must drop that tail
// first, or the file reads as unresolved and the check goes quiet or reports the wrong location.
function screenPathPart(url) {
  return String(url).replace(/[?#][\s\S]*$/, '');
}
// A screen source is read only when its path is a regular file. An empty path part ("?a") resolves
// to the lock's DIRECTORY, which existsSync accepts and readFileSync then throws on (EISDIR) — so a
// directory, like a missing file, takes the branch each check already has for an unresolved url.
function isFile(p) {
  try { return statSync(p).isFile(); } catch { return false; }
}
function derivedAssetTest(lock, lockDir) {
  const declared = new Set();
  for (const s of Array.isArray(lock.screens) ? lock.screens : []) {
    const u = String(s?.url || '');
    if (!u) continue;
    if (/^file:\/\//i.test(u)) { try { declared.add(fileURLToPath(u)); } catch { /* not a local path */ } }
    else if (!/^https?:\/\//i.test(u)) {
      declared.add(resolve(lockDir, u));
      declared.add(resolve(lockDir, screenPathPart(u)));
    }
  }
  const anchor = resolve(lockDir, 'assets');
  return (f) => {
    const r = relative(anchor, f.abs);
    const inside = r !== '' && r !== '..' && !r.startsWith('..' + sep) && !isAbsolute(r);
    return inside && !declared.has(f.abs);
  };
}

// ================================================================ LOCK INVARIANTS

function checkSchemaSanity(lock, lockLabel) {
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const miss = (k) => add('ERROR', 'schema-sanity', lockLabel, `missing required key "${k}"`);

  for (const k of ['meta', 'tokens', 'fonts', 'screens', 'caps']) if (!(k in lock)) miss(k);

  if (isObj(lock.meta)) {
    for (const k of ['name', 'capturedAt', 'chromiumBuild']) if (!(k in lock.meta)) miss(`meta.${k}`);
  } else if ('meta' in lock) add('ERROR', 'schema-sanity', lockLabel, '"meta" must be an object');

  if (isObj(lock.tokens)) {
    if (!isObj(lock.tokens.colors)) miss('tokens.colors');
    else if (!isObj(lock.tokens.colors.light)) miss('tokens.colors.light');
  } else if ('tokens' in lock) add('ERROR', 'schema-sanity', lockLabel, '"tokens" must be an object');

  if ('fonts' in lock) {
    if (!Array.isArray(lock.fonts)) add('ERROR', 'schema-sanity', lockLabel, '"fonts" must be an array');
    else lock.fonts.forEach((f, i) => {
      for (const k of ['family', 'files', 'fontChecks']) if (!isObj(f) || !(k in f)) miss(`fonts[${i}].${k}`);
    });
  }

  if ('screens' in lock) {
    if (!Array.isArray(lock.screens)) {
      add('ERROR', 'schema-sanity', lockLabel, '"screens" must be an array');
    } else if (lock.screens.length === 0) {
      // Legal for a fresh capture (capture-figma emits screens: []) — but nothing can render yet.
      add('WARN', 'schema-sanity', lockLabel,
        '"screens" is empty — fine for a fresh capture; add screens[] before render/diff/verify can run');
    } else {
      const REQ = ['id', 'mode', 'captureWidth', 'captureHeight', 'dpr', 'colorScheme', 'url'];
      // Reference + thresholds are required UNLESS the screen is marked netNew (CONTRACT.md
      // §Content lock): net-new screens have no external reference by definition — the pixel
      // gates don't apply; content-lock/disclosures/source lint carry them.
      const REQ_REFERENCED = ['referenceImage', 'passThreshold', 'tileCeiling'];
      lock.screens.forEach((s, i) => {
        if (!isObj(s)) { add('ERROR', 'schema-sanity', lockLabel, `screens[${i}] must be an object`); return; }
        for (const k of REQ) if (!(k in s)) miss(`screens[${i}].${k}`);
        if (s.netNew !== true) for (const k of REQ_REFERENCED) if (!(k in s)) miss(`screens[${i}].${k}`);
        if ('mode' in s && !['A', 'B1', 'B2'].includes(s.mode))
          add('ERROR', 'schema-sanity', lockLabel, `screens[${i}].mode "${s.mode}" is not one of A|B1|B2`);
        if ('dpr' in s && ![1, 2].includes(s.dpr))
          add('ERROR', 'schema-sanity', lockLabel, `screens[${i}].dpr ${s.dpr} must be 1 or 2`);
        if ('colorScheme' in s && !['light', 'dark'].includes(s.colorScheme))
          add('ERROR', 'schema-sanity', lockLabel, `screens[${i}].colorScheme "${s.colorScheme}" must be light|dark`);
      });
    }
  }

  // Optional renderer policy (render.mjs, design-lock.schema.json "render"). render.mjs refuses
  // a malformed policy with exit 2, but only when a render runs; checking it here moves that
  // refusal to the cheap gate that runs first, so a lock that asked for "offline" and misspelled
  // it is caught before anyone spends a render on it. Same rules as render.mjs's own parser.
  if ('render' in lock) {
    const r = lock.render;
    const shape = 'allowed keys: network ("observe" | "offline"), allowHosts (array of non-empty host strings)';
    if (!isObj(r)) {
      add('ERROR', 'schema-sanity', lockLabel, `"render" must be an object — ${shape}`);
    } else {
      for (const k of Object.keys(r)) {
        if (k !== 'network' && k !== 'allowHosts') add('ERROR', 'schema-sanity', lockLabel, `render has unknown key "${k}" — ${shape}`);
      }
      if ('network' in r && r.network !== 'observe' && r.network !== 'offline') {
        add('ERROR', 'schema-sanity', lockLabel, `render.network ${JSON.stringify(r.network)} is not one of the allowed values "observe", "offline"`);
      }
      if ('allowHosts' in r) {
        if (!Array.isArray(r.allowHosts)) {
          add('ERROR', 'schema-sanity', lockLabel, '"render.allowHosts" must be an array of non-empty host strings, e.g. ["fonts.example.com"]');
        } else {
          r.allowHosts.forEach((h, i) => {
            // Hostname only — render.mjs refuses a scheme, port, userinfo or whitespace in an
            // entry (it would silently never match a request's host), so the same shape is
            // refused here, before a render is spent on it.
            if (typeof h !== 'string' || !/^[^:/@\s]+$/.test(h)) {
              add('ERROR', 'schema-sanity', lockLabel, `render.allowHosts[${i}] ${JSON.stringify(h)} must be a bare hostname (no scheme, port, userinfo or whitespace), e.g. "fonts.example.com"`);
            }
          });
        }
      }
    }
  }

  if ('caps' in lock) {
    if (!isObj(lock.caps)) add('ERROR', 'schema-sanity', lockLabel, '"caps" must be an object');
    else {
      for (const k of ['maxPassThreshold', 'maxTileCeiling', 'maxMaskedAreaPct']) if (!(k in lock.caps)) miss(`caps.${k}`);
      if (isObj(lock.caps.maxPassThreshold)) {
        for (const k of ['A', 'B1', 'B2']) if (!(k in lock.caps.maxPassThreshold)) miss(`caps.maxPassThreshold.${k}`);
      }
    }
  }
}

function checkCapsEnforcement(lock, lockLabel) {
  const caps = lock.caps;
  if (!caps || typeof caps !== 'object') {
    add('SKIP', 'caps-enforcement', lockLabel, 'caps missing/malformed — enforcement skipped (schema-sanity reports it)');
    return;
  }
  for (const s of Array.isArray(lock.screens) ? lock.screens : []) {
    if (!s || typeof s !== 'object') continue;
    const cap = caps.maxPassThreshold?.[s.mode];
    if (typeof cap === 'number' && typeof s.passThreshold === 'number' && s.passThreshold > cap) {
      add('ERROR', 'caps-enforcement', lockLabel,
        `screen "${s.id}" passThreshold ${s.passThreshold} exceeds caps.maxPassThreshold.${s.mode} = ${cap} — a stubborn screen is fixed, not waved through`);
    }
    if (typeof caps.maxTileCeiling === 'number' && typeof s.tileCeiling === 'number' && s.tileCeiling > caps.maxTileCeiling) {
      add('ERROR', 'caps-enforcement', lockLabel,
        `screen "${s.id}" tileCeiling ${s.tileCeiling} exceeds caps.maxTileCeiling = ${caps.maxTileCeiling} — a stubborn screen is fixed, not waved through`);
    }
  }
}

// CONTRACT.md §Provenance: derived token artifacts are one-way emissions of the lock's tokens.
// Re-derive every hash offline; a mismatch means a derived file was hand-edited or the lock's
// tokens drifted after derivation. Absent receipt = legacy lock, single WARN (never a failure).
function checkProvenance(lock, lockDir, lockLabel) {
  const FIX = 'Fix: re-run capture-figma --derive (or re-capture)';
  const prov = lock.meta?.provenance;
  if (!prov) {
    add('WARN', 'provenance', lockLabel,
      'lock predates the provenance chain (no meta.provenance) — re-derive to enable tamper detection on assets/tokens.css, tailwind.tokens.cjs and tokens.dtcg.json');
    return;
  }
  const sha = (buf) => 'sha256:' + createHash('sha256').update(buf).digest('hex');

  const nowTokens = sha(JSON.stringify(lock.tokens));
  if (prov.lockTokensHash !== nowTokens) {
    add('ERROR', 'provenance', lockLabel,
      `lock tokens changed since derivation (receipt ${String(prov.lockTokensHash).slice(0, 19)}… vs current ${nowTokens.slice(0, 19)}…) — derived artifacts are stale. ${FIX}`);
  }

  const artifacts = prov.artifacts ?? {};
  if (Object.keys(artifacts).length === 0) {
    add('ERROR', 'provenance', lockLabel, `meta.provenance.artifacts is empty — nothing to verify. ${FIX}`);
    return;
  }
  for (const [rel, expected] of Object.entries(artifacts)) {
    const abs = resolve(lockDir, rel);
    if (!existsSync(abs)) {
      add('ERROR', 'provenance', rel, `derived artifact missing (recorded in meta.provenance). ${FIX}`);
      continue;
    }
    const actual = sha(readFileSync(abs));
    if (actual !== expected) {
      add('ERROR', 'provenance', rel,
        `hash mismatch — hand-edited or stale (expected ${String(expected).slice(0, 19)}…, got ${actual.slice(0, 19)}…). Derived artifacts are one-way: edit the lock, never this file. ${FIX}`);
    }
  }
}

function checkMaskBudget(lock, lockLabel) {
  const capPct = lock.caps?.maxMaskedAreaPct;
  for (const s of Array.isArray(lock.screens) ? lock.screens : []) {
    if (!s || typeof s !== 'object' || !Array.isArray(s.maskedRegions)) continue;
    let area = 0;
    s.maskedRegions.forEach((m, i) => {
      const r = m?.rect;
      if (r && typeof r.width === 'number' && typeof r.height === 'number') area += r.width * r.height;
      const reason = typeof m?.reason === 'string' ? m.reason : '';
      if (reason.trim().length < 8) {
        add('ERROR', 'mask-budget', lockLabel,
          `screen "${s.id}" maskedRegions[${i}].reason "${reason}" is ${reason.trim().length} chars — every mask needs a real reason (>= 8 chars)`);
      }
    });
    const frame = (s.captureWidth || 0) * (s.captureHeight || 0);
    if (frame > 0 && typeof capPct === 'number') {
      const ratio = area / frame;
      if (ratio > capPct) {
        add('ERROR', 'mask-budget', lockLabel,
          `screen "${s.id}" masked area ${(ratio * 100).toFixed(2)}% of frame exceeds caps.maxMaskedAreaPct = ${(capPct * 100).toFixed(1)}% — masks hide evidence; shrink them or fix the dynamic content`);
      }
    }
  }
}

// ================================================================ SOURCE ADHERENCE

// Raw hex outside :root / [data-theme] token scopes. Guards skip HTML numeric
// entities (&#8212;), href/id anchors, and url(#fragment) references.
function scanHexHits(buf) {
  const hits = [];
  const re = /#([0-9a-fA-F]{3,8})(?![0-9a-zA-Z_-])/g;
  let m;
  while ((m = re.exec(buf))) {
    const before = buf.slice(Math.max(0, m.index - 10), m.index);
    if (/&$/.test(before)) continue;
    if (/(?:href|id)\s*=\s*["']?$/i.test(before)) continue;
    if (/url\(\s*["']?$/i.test(before)) continue;
    hits.push({ index: m.index, value: m[1] });
  }
  return hits;
}

// A utility framework writes a space inside an arbitrary value as "_": text-[hsl(0_100%_50%)] is
// hsl(0 100% 50%), and shadow-[0_1px_#0a0b0d_inset] holds the hex #0a0b0d. Each "_" inside such a
// value becomes a space, one character for one, so the colour scanners read the value as CSS and
// every offset is unchanged. Only a utility's value is spaced, told by where its "[" stands: right
// after a "-" (bg-[…]), or at the start of a class token (after a space, a quote or a variant's
// ":") when the group opens with a property and a colon ([color:…], [--brand:…]). A selector
// ([data-target=#add_item]), a link ([#bad_idea](…)), an index (cache[to_rgb(1,2,3)]) and a
// variant ([&_p]:) are none of these and stay as written, so their "#add" is still no hex. The
// value runs to its own "]": brackets nest (theme(colors.red[500])), a quote is just a character
// (url('a.png')), and whitespace ends every open group, since a class token holds none. One pass
// with a stack of open brackets: linear, whatever the input.
const ARBITRARY_PROPERTY = /^-{0,2}[a-zA-Z][\w-]*:/;
function spaceArbitraryValues(s) {
  const spans = []; // [index of "[", index of its "]"] of each value; one closed inside another comes first
  const open = []; // { at, value } for each "[" not yet closed
  let i = s.indexOf('[');
  while (i !== -1 && i < s.length) {
    const c = s.charCodeAt(i);
    if (c === 91) { // [
      const prev = s[i - 1];
      open.push({ at: i, value: prev === '-' || ((prev === undefined || /[\s"'`:]/.test(prev)) && ARBITRARY_PROPERTY.test(s.slice(i + 1, i + 66))) });
    } else if (c === 93) { // ]
      const o = open.pop();
      if (o?.value) spans.push([o.at, i]);
    } else if (c === 32 || (c >= 9 && c <= 13)) open.length = 0;
    i = open.length ? i + 1 : s.indexOf('[', i + 1); // with nothing open, nothing matters before the next "["
  }
  if (spans.length === 0) return s;
  spans.sort((a, b) => a[0] - b[0]);
  const parts = [];
  let at = 0;
  for (const [from, to] of spans) {
    if (from < at) continue; // inside a value already spaced
    parts.push(s.slice(at, from), s.slice(from, to).replace(/_/g, ' '));
    at = to;
  }
  parts.push(s.slice(at));
  return parts.join('');
}

// rgb()/rgba()/hsl()/hsla() colour literals: the same raw colour as a hex, in another notation.
// [{ index, raw, hex }], hex as 6 digits (8 when alpha < 1) so the hex bands and the white/black
// carve-out apply unchanged. Alpha 0 (a gradient fading out) is `transparent` and not counted. Only all-literal arguments count: a var() or calc() channel holds a
// '(' that [^()]* cannot cross, so a colour composed from tokens never matches, and an argument
// list that does not parse as a colour is not one. Linear: [^()]* stops at the next parenthesis.
// `shown` is the same text before spaceArbitraryValues: a finding quotes the colour as written.
function scanColorFunctionHits(buf, shown = buf) {
  const hits = [];
  const re = /\b(rgba?|hsla?)\(([^()]*)\)/gi;
  let m;
  while ((m = re.exec(buf))) {
    const hex = colorFunctionHex(m[1].toLowerCase(), m[2]);
    if (hex) hits.push({ index: m.index, raw: shown.slice(m.index, m.index + m[0].length).replace(/\s+/g, ' '), hex });
  }
  return hits;
}
// CSS Color 4 arguments: comma or space separated, optional `/ alpha`, numbers or percentages,
// hue in deg (default), grad, rad or turn, `none` as 0. Number() reads each token, so no regex
// here backtracks over a long argument. Out-of-range channels clamp, as CSS does.
function colorFunctionHex(fn, args) {
  const s = args.trim().toLowerCase();
  let parts;
  let alpha = null;
  if (s.includes(',')) {
    parts = s.split(',').map((p) => p.trim());
    if (parts.length === 4) alpha = parts.pop();
  } else {
    const slash = s.split('/');
    if (slash.length > 2) return null;
    parts = slash[0].trim().split(/\s+/);
    if (slash.length === 2) alpha = slash[1].trim();
  }
  if (parts.length !== 3) return null;
  const num = (p, units = {}) => {
    if (p === 'none') return { v: 0, pct: false };
    let k = '';
    for (const u of ['%', ...Object.keys(units)]) if (p.endsWith(u) && u.length > k.length) k = u;
    const body = k ? p.slice(0, -k.length) : p;
    if (!/^[+-]?[\d.]+(?:e[+-]?\d+)?$/.test(body)) return null;
    const v = Number(body);
    if (!Number.isFinite(v)) return null;
    return k === '%' ? { v, pct: true } : { v: v * (units[k] ?? 1), pct: false };
  };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  let rgb;
  if (fn.startsWith('rgb')) {
    const ch = parts.map((p) => num(p));
    if (ch.some((c) => !c)) return null;
    rgb = ch.map((c) => clamp(c.pct ? c.v * 2.55 : c.v, 0, 255));
  } else {
    const h = num(parts[0], { deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 });
    const [sat, lig] = [num(parts[1]), num(parts[2])];
    if (!h || h.pct || !sat || !lig) return null;
    const S = clamp(sat.v, 0, 100) / 100;
    const L = clamp(lig.v, 0, 100) / 100;
    const H = ((h.v % 360) + 360) % 360;
    const f = (n) => {
      const k = (n + H / 30) % 12;
      return 255 * (L - S * Math.min(L, 1 - L) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    };
    rgb = [f(0), f(8), f(4)];
  }
  let a = 1;
  if (alpha != null) {
    const av = num(alpha);
    if (!av) return null;
    a = clamp(av.pct ? av.v / 100 : av.v, 0, 1);
  }
  if (a === 0) return null; // fully transparent is the `transparent` keyword, no colour to tokenize
  const hex2 = (v) => Math.round(v).toString(16).padStart(2, '0');
  return rgb.map(hex2).join('') + (a < 1 ? hex2(a * 255) : '');
}

// The CSS named colours (CSS Color 4 <named-color>), keyword → the hex it paints. `transparent`,
// `currentColor` and the system colours (Canvas, ButtonText, …) are not here: none is a literal
// colour. The table was read back from Chromium (canvas fillStyle), not typed from memory.
const NAMED_COLOURS = new Map(('aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc '
  + 'bisque ffe4c4 black 000000 blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 '
  + 'cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc '
  + 'crimson dc143c cyan 00ffff darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 '
  + 'darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc '
  + 'darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f '
  + 'darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 '
  + 'dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc '
  + 'ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 '
  + 'honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa '
  + 'lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff '
  + 'lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a '
  + 'lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de '
  + 'lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa '
  + 'mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee '
  + 'mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa '
  + 'mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 '
  + 'orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee '
  + 'palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 '
  + 'purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 '
  + 'sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd '
  + 'slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 '
  + 'thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 '
  + 'yellow ffff00 yellowgreen 9acd32').match(/\S+ \S+/g).map((pair) => pair.split(' ')));
const NAMED_ALT = [...NAMED_COLOURS.keys()].join('|');
// A keyword standing as a value of its own: not the tail of an identifier (--brand-red, .red,
// #red, darkred) and not a function or the head of a longer word (red-500, tan()).
const NAMED_IN_VALUE = new RegExp(`(?<![\\w.#@$-])(?:${NAMED_ALT})(?![\\w-]|\\s*\\()`, 'gi');
// A declaration: property, then a value that runs to the next `;`, `{` or `}` (or to the end of a
// style attribute). PAINT_PROP says whether the value can hold a colour: any property that ends
// in `color`, the paint shorthands and their longhands, with or without a vendor prefix. A custom
// property is read only when its whole value is one keyword: `--state: on` is nobody's colour.
// The (?<![\w-]) pin is a performance guard, as in stripTokenScopes: a property cannot start in the
// middle of a word, and without the pin every character of a long run (an embedded base64 font) is
// tried as a start, which is quadratic (MEASURED: 200,000 characters, 20.6 s without, 1 ms with).
const CSS_DECL = /(?<![\w-])(-{0,2}[a-z][\w-]*)\s*:([^;{}]*)/gi;
const PAINT_PROP = /^(?:-(?:webkit|moz|ms|o)-)?(?:(?:[a-z-]+-)?color|(?:background|border|outline|text-decoration|text-emphasis|column-rule|text-stroke)(?:-[a-z-]+)?|fill|stroke|box-shadow|text-shadow|filter)$/i;
// In script and JSX a colour is a quoted value on a paint key: `style.color = "navy"`,
// `{ backgroundColor: 'navy' }`, `fill="navy"`. An unquoted `color: navy` there is a variable.
const JS_COLOUR_VALUE = new RegExp(
  `(?<![\\w$-])(?:color|background|backgroundColor|border(?:Top|Right|Bottom|Left)?Color|outlineColor|caretColor|accentColor|textDecorationColor|fill|stroke|stopColor|floodColor|stop-color|flood-color|bgcolor)["']?\\s*[:=]\\s*(["'\`])\\s*(${NAMED_ALT})\\s*\\1`, 'gi');
const blankStringsAndUrls = (v) => v.replace(/url\([^)]*\)|"[^"]*"|'[^']*'/gi, spaceFill);
// The condition of @supports / @media / @container, blanked: `@supports (color: color-mix(in lab,
// red, red))` asks the browser a question and paints nothing. The block it opens is still read.
const blankAtRuleConditions = (css) => css.replace(/@(?:supports|media|container)\b[^{};]*(?=\{)/gi, spaceFill);

// Colour keywords used as a paint, outside token scopes: [{ index, raw, hex }], the shape
// scanColorFunctionHits returns, so the hex bands and the white/black carve-out apply unchanged.
// Read where a keyword can only be a colour: a paint declaration (stylesheet, <style>, style
// attribute), a paint attribute whose whole value is the keyword (fill="navy"), and a quoted value
// on a paint key in script or JSX. Never in prose, a class name or any other attribute.
function scanNamedColourHits(f) {
  const hits = [];
  const hit = (index, word) => hits.push({ index, raw: word.toLowerCase(), hex: NAMED_COLOURS.get(word.toLowerCase()) });
  const inJs = (js, base) => {
    for (const m of js.matchAll(JS_COLOUR_VALUE)) hit(base + m.index, m[2]);
  };
  for (const { css, offset } of declarationTexts(f)) {
    for (const d of blankAtRuleConditions(css).matchAll(CSS_DECL)) {
      const valueAt = offset + d.index + d[0].length - d[2].length;
      if (d[1].startsWith('--')) {
        const whole = d[2].replace(/!important\s*$/i, '').trim();
        if (NAMED_COLOURS.has(whole.toLowerCase())) hit(valueAt + d[2].indexOf(whole), whole);
      } else if (PAINT_PROP.test(d[1])) {
        for (const m of blankStringsAndUrls(d[2]).matchAll(NAMED_IN_VALUE)) hit(valueAt + m.index, m[0]);
      }
    }
  }
  if (f.ext === '.html') {
    const scripts = [];
    styleBlocks(f.content, scripts);
    for (const b of scripts) inJs(stripJsComments(b.js), b.offset);
    for (const a of tagAttributeValues(f.content, COLOR_ATTRS, false)) {
      if (a.name !== 'style' && !CLASS_ATTRS.has(a.name) && NAMED_COLOURS.has(a.value.trim().toLowerCase())) hit(a.index, a.value.trim());
    }
  } else if (JSY_EXTS.has(f.ext)) {
    inJs(stripJsComments(f.content), 0);
  }
  return hits;
}

// oklch()/oklab()/lab()/lch()/hwb()/color(): a raw colour in a notation this file does not convert
// to sRGB. [{ index, raw }]. Only an all-literal argument list counts, by the same [^()]* rule as
// rgb(): a channel from var() or calc(), or a relative colour (`from var(--x) …`), holds a '(' and
// never matches. The arguments must read as a colour (three channels, optional `/ alpha`, and for
// color() a colour space or profile name first), so a script's own `color(d)` or `lab(a, b)`
// call is not one.
function scanModernColourHits(buf, shown = buf) {
  const hits = [];
  const channel = /^(?:none|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:%|deg|grad|rad|turn)?)$/;
  for (const m of buf.matchAll(/(?<![\w$.-])(oklch|oklab|lab|lch|hwb|color)\(([^()]*)\)/gi)) {
    const slash = m[2].toLowerCase().split('/');
    if (slash.length > 2) continue;
    const parts = slash[0].trim().split(/\s+/);
    if (m[1].toLowerCase() === 'color') parts.shift();
    if (parts.length !== 3 || !parts.every((p) => channel.test(p))) continue;
    if (slash.length === 2) {
      const alpha = slash[1].trim();
      if (!channel.test(alpha)) continue;
      if (parseFloat(alpha) === 0) continue; // fully transparent, as in colorFunctionHex
    }
    hits.push({ index: m.index, raw: shown.slice(m.index, m.index + m[0].length).replace(/\s+/g, ' ') });
  }
  return hits;
}

// Every lock color, both modes, resolved to a comparable hex. Values that aren't parseable
// hex (var(...), rgba(...), etc.) are skipped silently — the goal is a suggestion, not a
// second schema check.
function collectLockColorHexes(lock) {
  const out = []; // { name, hex, mode }
  const colors = lock?.tokens?.colors;
  if (!colors || typeof colors !== 'object') return out;
  for (const mode of ['light', 'dark']) {
    const set = colors[mode];
    if (!set || typeof set !== 'object') continue;
    for (const [name, value] of Object.entries(set)) {
      const hex = typeof value === 'string' ? normalizeHex(value) : null;
      if (hex) out.push({ name, hex, mode });
    }
  }
  return out;
}

// Two calibrated bands, not one cutoff — snapping and suggesting are different questions.
// Picked to match this engine's OWN lock, not cited from color-science.md (that file argues
// AGAINST a single global step size — grain is finer near black than white, the cool half of
// the space is coarser — so it supplies no number and none should be attributed to it).
// Sanity-checked against fixtures/golden/design-lock.json's own tokens: `background` #F7F6F3
// vs `surface1` #FFFFFF — two DIFFERENT roles the lock deliberately keeps apart — sit at
// ΔE-ok 0.0272. That distance must fall in the middle band (worth reusing, not "the same
// token"), never the snap band, or this check would tell an author two of the lock's own
// colors are one color. It does: 0.0272 > OKLAB_SAME_COLOR (0.02) and < OKLAB_NEAR_MISS (0.10).
const OKLAB_SAME_COLOR = 0.02;  // at/under this, it IS the token — round-trip/anti-aliasing noise
const OKLAB_NEAR_MISS = 0.10;   // up to this, close enough to flag for reuse before growing the lock

function nearestLockColor(hex, lockColors) {
  let best = null;
  for (const c of lockColors) {
    const d = oklabDistance(hex, c.hex);
    if (d == null) continue;
    if (!best || d < best.d) best = { ...c, d };
  }
  return best;
}

// Where checkCssVars already knows to look for a project's token stylesheet(s); named here
// instead of asserting a fixed path that may not exist (see main()'s call site).
function tokensCssDescription(extraTokenCssPaths, rel) {
  const present = (extraTokenCssPaths || []).filter((p) => existsSync(p));
  if (present.length === 0) return 'in the stylesheet that defines your tokens';
  return `in ${present.map((p) => rel(p)).join(' or ')}`;
}

// Colour presentation attributes: SVG paints and their siblings, HTML's legacy bgcolor, style, and
// class (a Tailwind arbitrary value such as shadow-[0_1px_0_#FFF] is CSS; '#' never starts a
// plain class name, so nothing else in a class list can match).
// A page's class attribute and the bindings a framework writes it with (names in lower case, as
// attributesOf returns them). Their value is a class list or an expression that holds one.
const CLASS_ATTRS = new Set(['class', ':class', 'v-bind:class', 'x-bind:class', 'class:list', 'classname']);
const COLOR_ATTRS = new Set(['style', ...CLASS_ATTRS, 'fill', 'stroke', 'stop-color', 'flood-color',
  'lighting-color', 'color', 'bgcolor']);

// An html file's CSS contexts, laid into a blank copy of the file at their own offsets (same
// length, newlines kept, so a line in it is a line in the file): <style> bodies (token scopes and
// CSS comments blanked), inline <script> bodies (JS comments blanked) and the COLOR_ATTRS values.
// Prose and every other attribute stay blank: a hex in copy ("Order #12345678", a palette page
// quoting a token's value) is text, not a colour use (owner ruling: CSS contexts only). Each
// reader is one linear pass; a span two readers disagree on (malformed markup) is read once.
function htmlColorContexts(content) {
  const scripts = [];
  const spans = [
    ...styleBlocks(content, scripts).map((b) => ({ index: b.offset, text: stripTokenScopes(stripCssComments(b.css)) })),
    ...scripts.map((b) => ({ index: b.offset, text: stripJsComments(b.js) })),
    ...tagAttributeValues(content, COLOR_ATTRS, false).map((a) => ({ index: a.index, text: a.value })),
  ].sort((x, y) => x.index - y.index);
  const parts = [];
  let at = 0;
  for (const sp of spans) {
    if (sp.index < at) continue;
    parts.push(spaceFill(content.slice(at, sp.index)), sp.text);
    at = sp.index + sp.text.length;
  }
  parts.push(spaceFill(content.slice(at)));
  return parts.join('');
}

// One tag as openTagsOf cut it, read strictly: "<Name", then attributes, each after whitespace
// (name, name="…", name='…', name={…} or a {…} spread, with nothing around the "="), then ">" or
// "/>". Returns { name, selfClosing, copy }, or null when anything in it is not that: `a <b && c>`
// and `Map<string, string>` are no tags. `copy` holds the [from, to) inside the tag of each value
// of a text attribute (TEXT_ATTRS), of key or of data-testid that is one literal on one line and
// is more than a bare hex.
const COPY_LITERAL = /^\{\s*(?:"([^"\n\\]*)"|'([^'\n\\]*)'|`([^`\n\\$]*)`)\s*\}$/;
const ONLY_HEX = /^\s*#[0-9a-fA-F]{3,8}\s*$/; // nothing but a colour: a value handed over, not copy
function readJsxTag(tag) {
  const name = /^<([a-zA-Z][\w:.-]*)/.exec(tag)[1];
  const copy = [];
  const isCopy = (attr) => TEXT_ATTRS.has(attr) || attr === 'key' || attr === 'data-testid';
  const attrRe = /[a-zA-Z_$][\w$:.-]*/y;
  let i = name.length + 1;
  for (;;) {
    let j = i;
    while (j < tag.length && /\s/.test(tag[j])) j += 1;
    if (tag[j] === '>') return j === tag.length - 1 ? { name, selfClosing: false, copy } : null;
    if (tag[j] === '/') return tag[j + 1] === '>' && j === tag.length - 2 ? { name, selfClosing: true, copy } : null;
    if (j === i) return null; // an attribute follows whitespace
    if (tag[j] === '{') {
      i = skipBraces(tag, j);
      if (i === -1) return null;
      continue;
    }
    attrRe.lastIndex = j;
    const attr = attrRe.exec(tag)?.[0];
    if (!attr) return null;
    i = j + attr.length;
    if (tag[i] !== '=') continue; // a bare attribute
    const q = tag[i + 1];
    let end;
    if (q === '"' || q === "'") {
      end = tag.indexOf(q, i + 2) + 1;
      if (end === 0) return null;
      const value = tag.slice(i + 2, end - 1);
      if (isCopy(attr) && !value.includes('\n') && !ONLY_HEX.test(value)) copy.push([i + 2, end - 1]);
    } else if (q === '{') {
      end = skipBraces(tag, i + 1);
      if (end === -1) return null;
      const literal = isCopy(attr) && COPY_LITERAL.exec(tag.slice(i + 1, end));
      if (literal && !ONLY_HEX.test(literal[1] ?? literal[2] ?? literal[3])) copy.push([i + 1, end]);
    } else return null;
    i = end;
  }
}

// In script and JSX a "#" with hex digits is a finding wherever it stands, except in the two
// places where its position in the syntax says it is copy and cannot be a style value. Nothing is
// excused by how a name or a word looks: an identifier named `title` (a variable, a default, a
// field, an enum member), a capitalised word before the hex, a path before it, a private name
// (#add) and a string this reader cannot class all fire. A false alarm costs one look; a colour
// that goes silent ships.
//   quiet   the value of a text attribute, of key or of data-testid, written on a tag that reads
//           as a tag from "<Name" to its ">" (readJsxTag), as one literal on one line: name="…",
//           name='…', name={"…"}, name={'…'}, or name={`…`} with no ${…} in it
//   quiet   the text that directly follows an element's opening tag, up to the next "<", ">", "{"
//           or "}", and the text that directly precedes its closing tag, back to the last one.
//           An element is an opening tag and the closing tag of the same name that pairs with
//           it; a style or script element holds code and is left out. Tags pair wherever they
//           are written, in two strings three lines apart too ("<li>" … "</li>"), so a span is
//           text only if it holds none of the characters code is made of: a quote, a backtick,
//           ";", "=", "(" (NOT_TEXT). An apostrophe in copy therefore fires
//   counts  everything else, and in both places a value that is nothing but a hex (ONLY_HEX):
//           <Chip>#d81b60</Chip> and title="#d81b60" hand a colour over
// No state runs through the file: a quote, a backtick or a brace earlier in it changes nothing
// further down, and what this reader gets wrong it gets wrong towards a finding. A "<Name" that
// does not read as a tag (or is longer than TAG_SCAN_CAP) excuses nothing and takes its name out
// of the element rule for the whole file. A type argument that does read as one
// (useState<string>) has no closing tag, so it is no element. Cannot see as copy, so they fire:
// text between two child elements, text between two {…} expressions, a string inside {…}, a text
// attribute whose value is an expression.
// Returns the excused spans as [from, to), in no order.
const NOT_TEXT = /["'`;=(]/;
const TAG_SCAN_CAP = 4000; // characters read from a "<Name" for its ">"
function jsxCopySpans(buf) {
  const spans = [];
  const events = []; // the opening and closing tags, each { at, name, open, end }
  const readAt = new Set(); // index of every "<Name" that read as a tag
  for (const t of openTagsOf(buf, true, TAG_SCAN_CAP)) {
    const tag = readJsxTag(t.tag);
    if (!tag) continue;
    readAt.add(t.index);
    for (const [from, to] of tag.copy) spans.push([t.index + from, t.index + to]);
    if (!tag.selfClosing) events.push({ at: t.index, name: tag.name, open: true, end: t.index + t.tag.length });
  }
  const untrusted = new Set();
  for (const m of buf.matchAll(/<([a-zA-Z][\w:.-]*)/g)) if (!readAt.has(m.index)) untrusted.add(m[1]);
  for (const m of buf.matchAll(/<\/([a-zA-Z][\w:.-]*)\s*>/g)) events.push({ at: m.index, name: m[1], open: false });
  events.sort((a, b) => a.at - b.at);
  const stack = [];
  const openNow = new Map(); // name → how many of it are on the stack
  const isText = (c) => c !== '<' && c !== '>' && c !== '{' && c !== '}';
  const text = (from, to) => {
    const span = buf.slice(from, to);
    if (!NOT_TEXT.test(span) && !ONLY_HEX.test(span)) spans.push([from, to]);
  };
  for (const e of events) {
    if (e.open) {
      stack.push(e);
      openNow.set(e.name, (openNow.get(e.name) ?? 0) + 1);
      continue;
    }
    if (!openNow.get(e.name)) continue; // a closing tag with nothing to close
    let o;
    do {
      o = stack.pop();
      openNow.set(o.name, openNow.get(o.name) - 1);
    } while (o.name !== e.name); // an opening tag left above its pair never closed: no element
    if (untrusted.has(e.name) || /^(?:style|script)$/i.test(e.name)) continue;
    let k = o.end;
    while (k < buf.length && isText(buf[k])) k += 1;
    text(o.end, k);
    k = e.at;
    while (k > 0 && isText(buf[k - 1])) k -= 1;
    text(k, e.at);
  }
  return spans;
}
// index => true when the hex at that index of a script file sits in one of those spans.
function jsHexIsCopy(buf) {
  const spans = jsxCopySpans(buf);
  if (spans.length === 0) return () => false;
  const mask = new Uint8Array(buf.length);
  for (const [from, to] of spans) mask.fill(1, from, to);
  return (index) => mask[index] === 1;
}

function checkRawHex(lock, files, rel, tokensCssDesc) {
  const lockColors = collectLockColorHexes(lock);
  for (const f of files) {
    let buf;
    if (f.ext === '.css') buf = stripTokenScopes(stripCssComments(f.content));
    else if (f.ext === '.html') buf = htmlColorContexts(f.content);
    else buf = stripJsComments(f.content); // .js/.jsx/.tsx/.ts
    const spaced = spaceArbitraryValues(buf);
    const isCopy = JSY_EXTS.has(f.ext) ? jsHexIsCopy(buf) : () => false;
    const grouped = new Map(); // value → { count, firstIdx }
    for (const h of scanHexHits(spaced)) {
      if (isCopy(h.index)) continue;
      const g = grouped.get(h.value.toLowerCase()) || { count: 0, firstIdx: h.index, raw: h.value };
      g.count += 1;
      grouped.set(h.value.toLowerCase(), g);
    }
    // A functional literal groups by the colour it computes to (rgb(0,0,0) and rgb(0 0 0) are one
    // value), apart from hex groups so each finding names the notation the author wrote.
    for (const h of scanColorFunctionHits(spaced, buf)) {
      const key = `fn:${h.hex}`;
      const g = grouped.get(key) || { count: 0, firstIdx: h.index, raw: h.hex, fn: h.raw };
      g.count += 1;
      grouped.set(key, g);
    }
    // A keyword groups by its own name (`black` and rgb(0 0 0) are reported as written).
    for (const h of scanNamedColourHits(f)) {
      const key = `name:${h.raw}`;
      const g = grouped.get(key) || { count: 0, firstIdx: h.index, raw: h.hex, fn: h.raw };
      g.count += 1;
      grouped.set(key, g);
    }
    // A notation this file does not convert has no hex: no band, no carve-out, always an ERROR.
    const unconverted = new Map(); // raw → { count, firstIdx }
    for (const h of scanModernColourHits(f.ext === '.css' || f.ext === '.html' ? blankAtRuleConditions(spaced) : spaced, buf)) {
      const g = unconverted.get(h.raw.toLowerCase()) || { count: 0, firstIdx: h.index, raw: h.raw };
      g.count += 1;
      unconverted.set(h.raw.toLowerCase(), g);
    }
    for (const g of unconverted.values()) {
      add('ERROR', 'raw-hex', rel(f.abs),
        `raw colour ${g.raw} (${g.count}x) outside :root/[data-theme] — all colors must come from tokens.css vars`, lineOf(buf, g.firstIdx),
        `define it once as a token ${tokensCssDesc} and use the var — this notation is not compared with the lock's colours, so no nearest token is named`);
    }
    for (const [key, g] of grouped) {
      const valueLc = g.fn ? g.raw : key;
      const line = lineOf(buf, g.firstIdx);
      const nearest = lockColors.length > 0 ? nearestLockColor(g.raw, lockColors) : null;
      // All three bands are suggestions (what to do instead of this hex), including "no lock
      // token is close": it is the same slot's answer when the nearest-token search comes up
      // empty. No lock colors at all → no search ran → no suggestion.
      let suggestion = null;
      if (nearest) {
        const de = nearest.d < 1e-6 ? 'exact match' : nearest.d.toFixed(4);
        if (nearest.d <= OKLAB_SAME_COLOR) {
          suggestion = `same color — use var(--${nearest.name}) = #${nearest.hex} (mode ${nearest.mode}, ΔE-ok ${de}), ${tokensCssDesc}`;
        } else if (nearest.d <= OKLAB_NEAR_MISS) {
          suggestion = `nearest lock token var(--${nearest.name}) = #${nearest.hex} (mode ${nearest.mode}, ΔE-ok ${de}), ${tokensCssDesc} — prefer reusing it; if the design truly needs a distinct value, lock change + DECISIONS.md entry first`;
        } else {
          suggestion = 'no lock token is close — this is an off-lock value; derive it and add it to the lock plus a DECISIONS.md entry before using it';
        }
      }
      if (g.fn && ANCHOR_HEX.has(valueLc)) {
        add('WARN', 'raw-hex', rel(f.abs),
          `absolute white/black ${g.fn} = #${g.raw} outside a token scope (${g.count}x) — prefer a token var; WARN-only carve-out, every other raw colour is an ERROR`, line, suggestion);
      } else if (g.fn) {
        add('ERROR', 'raw-hex', rel(f.abs),
          `raw colour ${g.fn} = #${g.raw} (${g.count}x) outside :root/[data-theme] — all colors must come from tokens.css vars`, line, suggestion);
      } else if (ANCHOR_HEX.has(valueLc)) {
        add('WARN', 'raw-hex', rel(f.abs),
          `absolute white/black #${g.raw} outside a token scope (${g.count}x) — prefer a token var; WARN-only carve-out, every other raw hex is an ERROR`, line, suggestion);
      } else {
        add('ERROR', 'raw-hex', rel(f.abs),
          `raw hex #${g.raw} (${g.count}x) outside :root/[data-theme] — all colors must come from tokens.css vars`, line, suggestion);
      }
    }
  }
}

function checkCssVars(files, rel, extraTokenCssPaths) {
  const defined = new Set();
  const collectDefs = (content) => {
    let m;
    const defRe = /(--[A-Za-z0-9_-]+)\s*:/g;
    while ((m = defRe.exec(content))) defined.add(m[1]);
    const propRe = /setProperty\(\s*['"`](--[A-Za-z0-9_-]+)/g;
    while ((m = propRe.exec(content))) defined.add(m[1]);
  };
  for (const f of files) collectDefs(f.content);
  for (const p of extraTokenCssPaths) {
    if (existsSync(p)) collectDefs(readFileSync(p, 'utf8'));
  }
  for (const f of files) {
    const missing = new Map(); // name → { count, firstIdx }
    let m;
    const useRe = /var\(\s*(--[A-Za-z0-9_-]+)/g;
    while ((m = useRe.exec(f.content))) {
      if (defined.has(m[1])) continue;
      const g = missing.get(m[1]) || { count: 0, firstIdx: m.index };
      g.count += 1;
      missing.set(m[1], g);
    }
    for (const [name, g] of missing) {
      // A fixed distance-2 budget is a rewrite for a short name (random 3-char pairs land
      // within 2 about 1 in 9 of the time). Scale the budget to the name's own length instead:
      // require distance < half the bare name's length, and for names of 3 chars or less
      // (after stripping "--") allow only an exact single-character typo (distance === 1) —
      // never a coincidence-prone 2-edit "suggestion" on a 3-letter token.
      const bareLen = name.replace(/^--/, '').length;
      let candidates = [];
      for (const cand of defined) {
        if (cand === name) continue;
        const d = editDistance(name, cand);
        if (d > 2) continue;
        if (bareLen <= 3 ? d !== 1 : !(d < bareLen / 2)) continue;
        candidates.push({ name: cand, d });
      }
      // Deterministic tie-break: lowest distance, then lexicographically smallest name — never
      // "whichever was declared first", which made the suggestion depend on file order.
      candidates.sort((a, b) => a.d - b.d || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      const suggestion = candidates.length ? `did you mean var(${candidates[0].name})?` : null;
      add('ERROR', 'css-vars', rel(f.abs),
        `var(${name}) used ${g.count}x but never defined in the scanned files or assets/tokens.css`, lineOf(f.content, g.firstIdx), suggestion);
    }
  }
}

// WARN-only heuristic: px values on spacing properties / spacing utility classes
// that are not on the lock's spacing scale. 0 is always allowed.
function checkSpacing(files, rel, scale) {
  if (!Array.isArray(scale) || scale.length === 0) {
    add('SKIP', 'tokens-only-spacing', '(lock)', 'lock has no tokens.spacing scale — spacing-scale check skipped');
    return;
  }
  const onScale = (n) => n === 0 || scale.includes(n);
  // Ties round toward both neighbors, not silently down: 10px on [8,12,…] is equally close to
  // 8 and 12, and reporting only "nearest scale value: 8px" hides that 12 is an equally valid
  // fix.
  const nearestOnScale = (n) => {
    let bestDist = Infinity;
    let vals = [];
    for (const v of scale) {
      const dist = Math.abs(v - n);
      if (dist < bestDist) { bestDist = dist; vals = [v]; }
      else if (dist === bestDist) vals.push(v);
    }
    return vals.join('px or ') + 'px';
  };
  const PROP_RE = /(?<![\w-])(margin(?:-[a-z-]+)?|padding(?:-[a-z-]+)?|gap|row-gap|column-gap|inset(?:-[a-z-]+)?|top|right|bottom|left)\s*:\s*([^;{}]+)/gi;
  const TW_RE = /^-?(?:(?:m|p)[trblxyse]?|gap(?:-[xy])?|space-[xy]|inset(?:-[xy])?|top|right|bottom|left)-\[(\d+(?:\.\d+)?)px\]$/;

  for (const f of files) {
    const seen = new Set(); // dedupe per file+px
    const report = (n, where, absIdx) => {
      const key = `${n}`;
      if (seen.has(key)) return;
      seen.add(key);
      // The full scale rides with the nearest value: it is the menu of legal replacements.
      add('WARN', 'tokens-only-spacing', rel(f.abs),
        `spacing ${n}px (${where}) is off the lock's spacing scale`, lineOf(f.content, absIdx),
        `nearest scale value: ${nearestOnScale(n)}; full scale [${scale.join(', ')}]`);
    };
    const scanDecls = (cssText, baseOffset) => {
      let m;
      PROP_RE.lastIndex = 0;
      const re = new RegExp(PROP_RE.source, 'gi');
      while ((m = re.exec(cssText))) {
        let pm;
        const pxRe = /(\d+(?:\.\d+)?)px\b/g;
        while ((pm = pxRe.exec(m[2]))) {
          const n = parseFloat(pm[1]);
          if (!onScale(n)) report(n, `${m[1]}: ${m[2].trim()}`, baseOffset + m.index);
        }
      }
    };
    if (f.ext === '.css') scanDecls(stripCssComments(f.content), 0);
    if (f.ext === '.html') {
      for (const b of styleBlocks(f.content)) scanDecls(stripCssComments(b.css), b.offset);
      let m;
      const styleAttrRe = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
      while ((m = styleAttrRe.exec(f.content))) scanDecls(m[1] ?? m[2] ?? '', m.index);
    }
    // Tailwind-style arbitrary spacing values in class/className attributes
    let m;
    const classRe = /\bclass(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    while ((m = classRe.exec(f.content))) {
      for (const tok of (m[1] ?? m[2] ?? '').split(/\s+/)) {
        const tm = tok.match(TW_RE);
        if (tm && !onScale(parseFloat(tm[1]))) report(parseFloat(tm[1]), `class "${tok}"`, m.index);
      }
    }
  }
}

// WARN-only, the class of checkSpacing: four more scales a lock MAY declare, each held the way the
// spacing scale is. A family the lock does not declare is not judged, and one SKIP row names
// every such family ("unchecked must never read as clean").
//   tokens.opacity      [0.4, 0.72]            `opacity: <number | %>`; 0 and 1 are always allowed
//   tokens.blur         [8, 24]  (px)          `blur(<n>px)` in filter and backdrop-filter; 0 always allowed
//   tokens.zIndex       { overlay: 1000 }      `z-index: <integer>`; auto, 0, 1 and -1 always allowed
//                                              (order inside one component is not a layer)
//   tokens.breakpoints  { md: 768 }  (px)      a width or inline-size condition of @media or @container,
//                                              in the colon and the range syntax; one pixel under a
//                                              breakpoint (max-width: 767px, 767.98px) is that breakpoint
// Read in .css files, <style> blocks and style attributes, comments out. Not read, by name: a
// value from var() or calc(), a unit other than px for blur and breakpoints, a utility class, and
// a style object in script.
function checkTokenScales(lock, files, rel) {
  const t = lock.tokens ?? {};
  const list = (v) => (Array.isArray(v) ? v.filter((n) => typeof n === 'number' && Number.isFinite(n)) : []);
  const named = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v)
    ? Object.entries(v).filter(([, n]) => typeof n === 'number' && Number.isFinite(n)) : []);
  const scale = { opacity: list(t.opacity), blur: list(t.blur), zIndex: named(t.zIndex), breakpoints: named(t.breakpoints) };
  const undeclared = Object.keys(scale).filter((k) => scale[k].length === 0);
  if (undeclared.length) {
    add('SKIP', 'token-scales', '(lock)',
      `lock declares no ${undeclared.map((k) => `tokens.${k}`).join(', ')} — values of ${undeclared.length === 1 ? 'that family are' : 'those families are'} not held to a scale until the lock declares one`);
  }
  if (undeclared.length === Object.keys(scale).length) return;

  const same = (a, b) => Math.abs(a - b) < 1e-9;
  const tidy = (n) => String(Number(n.toFixed(4)));
  const nearestOf = (values, n) => {
    const best = Math.min(...values.map((v) => Math.abs(v - n)));
    return values.filter((v) => same(Math.abs(v - n), best));
  };
  const nearestNamed = (entries, n, unit) => {
    const near = nearestOf(entries.map(([, v]) => v), n);
    return entries.filter(([, v]) => near.includes(v)).map(([name, v]) => `${name} = ${v}${unit}`);
  };
  const DECL_RE = /(?<![\w-])(opacity|z-index|filter|backdrop-filter|-webkit-backdrop-filter)\s*:\s*([^;{}]+)/gi;
  const QUERY_RE = /@(media|container)\b([^{};]*)\{/gi;
  const WIDTH = '(?:min-width|max-width|width|min-inline-size|max-inline-size|inline-size)';
  const WIDTH_RES = [
    new RegExp(`(?<![\\w-])${WIDTH}\\s*:\\s*(\\d*\\.?\\d+)px`, 'gi'),
    /(?<![\w-])(?:width|inline-size)\s*[<>]=?\s*(\d*\.?\d+)px/gi,
    /(\d*\.?\d+)px\s*[<>]=?\s*(?:width|inline-size)(?![\w-])/gi,
  ];

  for (const f of files) {
    if (f.ext !== '.css' && f.ext !== '.html') continue;
    const seen = new Set(); // one finding per family and value in a file
    const report = (family, key, detail, at, suggestion) => {
      if (seen.has(`${family}:${key}`)) return;
      seen.add(`${family}:${key}`);
      add('WARN', 'token-scales', rel(f.abs), detail, lineOf(f.content, at), suggestion);
    };
    const scanDecls = (css, base) => {
      for (const m of css.matchAll(DECL_RE)) {
        const prop = m[1].toLowerCase();
        const raw = m[2].trim();
        const value = raw.replace(/\s*!important\s*$/i, '');
        const at = base + m.index;
        if (prop === 'opacity' && scale.opacity.length) {
          const v = value.match(/^(\d*\.?\d+)(%?)$/);
          if (!v) continue;
          const n = v[2] ? parseFloat(v[1]) / 100 : parseFloat(v[1]);
          if (same(n, 0) || same(n, 1) || scale.opacity.some((x) => same(x, n))) continue;
          report('opacity', tidy(n), `opacity ${tidy(n)} (opacity: ${raw}) is off the lock's opacity scale`, at,
            `nearest: ${nearestOf(scale.opacity, n).join(' or ')}; full scale [${scale.opacity.join(', ')}] (0 and 1 are always allowed)`);
        } else if (prop === 'z-index' && scale.zIndex.length) {
          if (!/^-?\d+$/.test(value)) continue;
          const n = parseInt(value, 10);
          if (Math.abs(n) <= 1 || scale.zIndex.some(([, x]) => x === n)) continue;
          report('zIndex', n, `z-index ${n} (z-index: ${raw}) is off the lock's layer scale`, at,
            `nearest: ${nearestNamed(scale.zIndex, n, '').map((x) => `tokens.zIndex.${x}`).join(' or ')}; full scale [${scale.zIndex.map(([k, x]) => `${k} ${x}`).join(', ')}] (auto, 0, 1 and -1 are always allowed)`);
        } else if (prop.endsWith('filter') && scale.blur.length) {
          for (const b of value.matchAll(/(?<![\w-])blur\(\s*(\d*\.?\d+)px\s*\)/gi)) {
            const n = parseFloat(b[1]);
            if (same(n, 0) || scale.blur.some((x) => same(x, n))) continue;
            report('blur', tidy(n), `blur ${tidy(n)}px (${prop}: ${raw}) is off the lock's blur scale`, at,
              `nearest: ${nearestOf(scale.blur, n).join('px or ')}px; full scale [${scale.blur.join(', ')}] px (0 is always allowed)`);
          }
        }
      }
    };
    const scanQueries = (css, base) => {
      if (!scale.breakpoints.length) return;
      for (const m of css.matchAll(QUERY_RE)) {
        for (const re of WIDTH_RES) {
          for (const w of m[2].matchAll(re)) {
            const n = parseFloat(w[1]);
            // On the scale, or the last pixel under it: max-width 767px and 767.98px both mean "below 768".
            if (scale.breakpoints.some(([, b]) => b - n >= -1e-9 && b - n <= 1 + 1e-9)) continue;
            report('breakpoints', tidy(n), `breakpoint ${tidy(n)}px (@${m[1].toLowerCase()} ${m[2].trim().replace(/\s+/g, ' ')}) is off the lock's breakpoints`, base + m.index,
              `nearest: ${nearestNamed(scale.breakpoints, n, 'px').map((x) => `tokens.breakpoints.${x}`).join(' or ')}; all [${scale.breakpoints.map(([k, x]) => `${k} ${x}`).join(', ')}] px`);
          }
        }
      }
    };
    if (f.ext === '.css') {
      const css = stripCssComments(f.content);
      scanDecls(css, 0);
      scanQueries(css, 0);
    } else {
      for (const b of styleBlocks(f.content)) {
        const css = stripCssComments(b.css);
        scanDecls(css, b.offset);
        scanQueries(css, b.offset);
      }
      for (const m of f.content.matchAll(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) scanDecls(m[1] ?? m[2] ?? '', m.index);
    }
  }
}

// WARN-only heuristic, same class as checkSpacing: font-size / font-weight declarations (and
// Tailwind text-[Npx] utilities) compared against the sizes/weights the lock's typography
// roles actually carry (widened with lock.fonts[*].weights — a shipped weight is legal even
// when no *role* names it, only its lookup-by-name for the "nearest role weight" hint does
// not apply to those). If the lock's roles have no numeric size field at all, there is nothing
// to compare against — SKIP, mirroring checkSpacing's empty-scale SKIP.
//
// Declarations this check cannot statically compare — rem/em/%/clamp()/var() sizes, the
// `font:` shorthand (which also carries a size this check does not parse out), and
// non-numeric font-weight values (bold/normal/lighter/bolder/var()) — are counted and
// reported per file as their own SKIP instead of passing through silently — the same
// "unchecked must never read as clean" principle checkUnreadableValues exists for. `@media`
// blocks are blanked out before scanning: the lock's typography carries no breakpoint
// dimension, so a responsive override is something this check structurally cannot judge, not
// a violation of the base scale.
function checkTypeScale(lock, files, rel) {
  const typo = lock.tokens?.typography;
  // Array-shaped typography (a malformed/legacy lock) would otherwise report the array INDEX
  // as a role name ("nearest role size: 0 16px") — treat it the same as typography being absent.
  const roleEntries = typo && typeof typo === 'object' && !Array.isArray(typo) ? Object.entries(typo) : [];
  const sizeEntries = []; // { role, size }
  const weightEntries = []; // { role, weight }
  for (const [role, spec] of roleEntries) {
    if (!spec || typeof spec !== 'object') continue;
    const size = typeof spec.sizePx === 'number' ? spec.sizePx : (typeof spec.fontSize === 'number' ? spec.fontSize : null);
    if (size != null) sizeEntries.push({ role, size });
    if (typeof spec.weight === 'number') weightEntries.push({ role, weight: spec.weight });
  }
  if (sizeEntries.length === 0) {
    add('SKIP', 'type-scale', '(lock)', 'lock typography carries no sizes — type-scale check skipped');
    return;
  }
  const sizes = sizeEntries.map((e) => e.size);
  const fontsWeights = Array.isArray(lock.fonts)
    ? lock.fonts.flatMap((f) => (Array.isArray(f?.weights) ? f.weights.filter((w) => typeof w === 'number') : []))
    : [];
  const legalWeights = new Set([...weightEntries.map((e) => e.weight), ...fontsWeights]);
  const nearestSize = (n) => sizeEntries.reduce((best, e) => (!best || Math.abs(e.size - n) < Math.abs(best.size - n) ? e : best), null);
  const nearestWeight = (n) => weightEntries.reduce((best, e) => (!best || Math.abs(e.weight - n) < Math.abs(best.weight - n) ? e : best), null);

  const TW_SIZE_RE = /^text-\[(\d+(?:\.\d+)?)px\]$/;
  const PX_ONLY_RE = /^\d+(?:\.\d+)?px$/;
  // Blanks whole @media blocks (one level of nesting) before the real scan runs on the result.
  const stripMediaBlocks = (css) => css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, spaceFill);

  for (const f of files) {
    const seenSize = new Set();
    const seenWeight = new Set();
    let unreadable = 0;
    const reportSize = (n, where, absIdx) => {
      if (sizes.includes(n) || seenSize.has(n)) return;
      seenSize.add(n);
      const near = nearestSize(n);
      add('WARN', 'type-scale', rel(f.abs),
        `font-size ${n}px (${where}) is off the lock's type scale`, lineOf(f.content, absIdx),
        `nearest role size: ${near.role} ${near.size}px`);
    };
    const reportWeight = (n, where, absIdx) => {
      if (weightEntries.length === 0 || legalWeights.has(n) || seenWeight.has(n)) return;
      seenWeight.add(n);
      const near = nearestWeight(n);
      add('WARN', 'type-scale', rel(f.abs),
        `font-weight ${n} (${where}) is off the lock's type scale`, lineOf(f.content, absIdx),
        `nearest role weight: ${near.role} ${near.weight}`);
    };
    const scanDecls = (cssTextRaw, baseOffset) => {
      const cssText = stripMediaBlocks(cssTextRaw);
      let m;
      const sizeRe = /font-size\s*:\s*(\d+(?:\.\d+)?)px\b/gi;
      while ((m = sizeRe.exec(cssText))) reportSize(parseFloat(m[1]), `font-size: ${m[1]}px`, baseOffset + m.index);
      const weightRe = /font-weight\s*:\s*(\d{3,4})\b/gi;
      while ((m = weightRe.exec(cssText))) reportWeight(parseFloat(m[1]), `font-weight: ${m[1]}`, baseOffset + m.index);
      // Every font-size declaration this check could NOT read (not a bare px number).
      const anySizeRe = /(?<![\w-])font-size\s*:\s*([^;{}]+)/gi;
      while ((m = anySizeRe.exec(cssText))) {
        if (!PX_ONLY_RE.test(m[1].trim())) unreadable += 1;
      }
      // The `font:` shorthand also carries a size this check does not parse out of it; only
      // count shorthand that has a digit somewhere (`font: inherit`/`font: menu` carry no size
      // to miss).
      const shorthandRe = /(?<![\w-])font\s*:\s*([^;{}]+)/gi;
      while ((m = shorthandRe.exec(cssText))) {
        if (/\d/.test(m[1])) unreadable += 1;
      }
      // Every font-weight declaration this check could NOT read (not a bare 3-4 digit number)
      // — a keyword (bold/normal/lighter/bolder) or var(...). Sizes are not the only dimension
      // this check can silently fail to verify; a keywords-only codebase must not read "ok" any
      // more than a rem-only one does.
      const anyWeightRe = /(?<![\w-])font-weight\s*:\s*([^;{}]+)/gi;
      while ((m = anyWeightRe.exec(cssText))) {
        if (!/^\d{3,4}$/.test(m[1].trim())) unreadable += 1;
      }
    };
    if (f.ext === '.css') scanDecls(stripCssComments(f.content), 0);
    if (f.ext === '.html') {
      for (const b of styleBlocks(f.content)) scanDecls(stripCssComments(b.css), b.offset);
      let m;
      const styleAttrRe = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
      while ((m = styleAttrRe.exec(f.content))) scanDecls(m[1] ?? m[2] ?? '', m.index);
    }
    // Tailwind-style arbitrary text size utility: text-[26px]
    let m;
    const classRe = /\bclass(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    while ((m = classRe.exec(f.content))) {
      for (const tok of (m[1] ?? m[2] ?? '').split(/\s+/)) {
        const tm = tok.match(TW_SIZE_RE);
        if (tm) reportSize(parseFloat(tm[1]), `class "${tok}"`, m.index);
      }
    }
    if (unreadable > 0) {
      const noun = unreadable === 1 ? 'declaration' : 'declarations';
      add('SKIP', 'type-scale', rel(f.abs),
        `${unreadable} font-size/font-weight ${noun} in units the static check cannot read (rem/em/%/clamp/var or \`font:\` shorthand for sizes; a keyword or var() for weights) — unchecked, not clean`);
    }
  }
}

function checkPlaceholders(files, rel) { // hue's patterns; {{...}} tightened so JSX style={{...}} never matches
  const patterns = [
    { re: /\{\{\s*[A-Za-z0-9_ .|-]+\s*\}\}/, label: 'unresolved {{placeholder}}' },
    { re: /\bTODO\b/, label: 'TODO marker' },
    { re: /\bFIXME\b/, label: 'FIXME marker' },
    { re: /lorem\s+ipsum/i, label: 'lorem ipsum' },
  ];
  for (const f of files) {
    for (const { re, label } of patterns) {
      const m = f.content.match(re);
      if (!m) continue;
      const count = (f.content.match(new RegExp(re.source, re.flags.includes('i') ? 'gi' : 'g')) || []).length;
      add('ERROR', 'placeholders', rel(f.abs),
        `${label} (${count}x): ${snippet(f.content, m.index)}`, lineOf(f.content, m.index));
    }
  }
}

// Attributes whose value a reader sees (a tooltip, a placeholder, a broken-image alt) or hears (a
// screen reader announces the aria text and alt). Copy in them is copy; data-* and the rest are not.
const TEXT_ATTRS = new Set(['alt', 'title', 'placeholder', 'aria-label', 'aria-description',
  'aria-roledescription', 'aria-valuetext', 'aria-placeholder']);

// The values of the named attributes of a page's tags: [{ name, value (raw), index }], tag by tag
// with attributesOf. Comments and script/style text are skipped (and <head> when skipHead, as
// blankNonContent drops it), in one forward pass, as an HTML tokenizer reads it: a tag,
// comment or raw-text region that never closes runs to the end of the file and ends the scan, so
// no character is read twice. (openTagsOf retries from every later '<', and the regexes behind
// blankNonContent rescan an unclosed region once per opener: both are quadratic on hostile input.)
function tagAttributeValues(html, names, skipHead) {
  const out = [];
  const n = html.length;
  const closer = { comment: /-->/g, head: /<\/head>/gi, script: /<\/script[\s/>]/gi, style: /<\/style>/gi };
  const skipTo = (re, from) => { re.lastIndex = from; const c = re.exec(html); return c ? c.index + c[0].length : -1; };
  let headCloses = true; // false once a search for </head> has reached the end of the file
  let i = html.indexOf('<');
  while (i !== -1) {
    if (html.startsWith('<!--', i)) {
      const k = skipTo(closer.comment, i + 4);
      if (k === -1) break;
      i = html.indexOf('<', k);
      continue;
    }
    if (!/[a-zA-Z]/.test(html[i + 1] ?? '')) { i = html.indexOf('<', i + 1); continue; }
    if (skipHead && headCloses && /^<head[\s>]/i.test(html.slice(i, i + 6))) {
      const k = skipTo(closer.head, i + 5);
      if (k !== -1) { i = html.indexOf('<', k); continue; }
      headCloses = false;
    }
    let j = i + 1;
    let end = -1;
    while (j < n) {
      const c = html[j];
      if (c === '>') { end = j; break; }
      if (c === '"' || c === "'") {
        const k = html.indexOf(c, j + 1);
        if (k === -1) break;
        j = k + 1;
        continue;
      }
      j += 1;
    }
    if (end === -1) break;
    const tag = html.slice(i, end + 1);
    const raw = /^<(script|style)(?![\w-])/i.exec(tag);
    if (raw) {
      const k = skipTo(closer[raw[1].toLowerCase()], end + 1);
      if (k === -1) break;
      i = html.indexOf('<', k);
      continue;
    }
    for (const [name, a] of attributesOf(tag)) {
      if (names.has(name) && a.offset >= 0) out.push({ name, value: a.value, index: i + a.offset });
    }
    i = html.indexOf('<', end + 1);
  }
  return out;
}
// The TEXT_ATTRS values of the body's tags, entities decoded (what a reader sees or hears).
const textAttributeValues = (html) => tagAttributeValues(html, TEXT_ATTRS, true)
  .map((a) => ({ value: decodeEntities(a.value), index: a.index }));

function checkEmDash(htmlFiles, rel) {
  for (const f of htmlFiles) {
    const visCount = (f.vis.match(/—/g) || []).length;
    const attrs = textAttributeValues(f.content).filter((a) => a.value.includes('—'));
    const count = visCount + attrs.reduce((s, a) => s + a.value.split('—').length - 1, 0);
    if (count === 0) continue;
    // The count is taken from visible text, so the line must be too. The first raw '—' in the
    // file can sit in a comment, the <head> or an attribute and name the wrong line (or none,
    // when the copy uses &mdash;). See visibleLines for why its first '—' is f.vis's first.
    // A dash in a text attribute (alt, title, aria-label…) is copy as well; the line reported is
    // whichever comes first (attrs is in document order, so attrs[0] is the first of them).
    const at = visibleLines(f.content).findIndex((l) => l.includes('—'));
    const visLine = at >= 0 ? at + 1 : undefined;
    const attrLine = attrs.length ? lineOf(f.content, attrs[0].index) : undefined;
    const first = visLine == null ? attrLine : attrLine == null ? visLine : Math.min(visLine, attrLine);
    const where = visCount > 0 ? snippet(f.vis, f.vis.indexOf('—'), 60) : snippet(attrs[0].value, attrs[0].value.indexOf('—'), 60);
    add('ERROR', 'em-dash', rel(f.abs),
      `${count} em-dash(es) in ${attrs.length ? 'visible text and text attributes' : 'visible text'} (hard rule: never ship em-dashes): ${where}`,
      first);
  }
}

function firstFamily(value) { // hue helper
  if (!value) return null;
  const v = String(value).trim();
  if (v.startsWith('var(')) return null;
  return v.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase();
}

function checkBannedFonts(lock, lockLabel, files, rel) {
  // (a) the lock's display/heading typography roles
  for (const role of ['display', 'heading']) {
    const fam = lock.tokens?.typography?.[role]?.family;
    const first = firstFamily(typeof fam === 'string' ? fam : null);
    if (first && BANNED_DISPLAY_FONTS.includes(first)) {
      add('WARN', 'banned-fonts', lockLabel, `tokens.typography.${role}.family is "${fam}" — ${FONT_WARN_TEXT}`);
    }
  }
  // (b) heading (h1-h6) / display-styled CSS rules in source (hue's logic, one level of var()
  // resolution). The lock half reads both the display and the heading role, so the source half
  // reads every heading level: h2-h6 used to pass with the same face h1 is warned for.
  for (const f of files) {
    const cssTexts = f.ext === '.css' ? [f.content]
      : f.ext === '.html' ? styleBlocks(f.content).map((b) => b.css) : [];
    if (cssTexts.length === 0) continue;
    const css = stripCssComments(cssTexts.join('\n'));
    const defs = {};
    let m;
    const defRe = /(--[\w-]+)\s*:\s*([^;}]+)[;}]/g;
    while ((m = defRe.exec(css))) defs[m[1]] = m[2].trim();
    const flagged = new Set();
    // The (?<![^{}]) pin is the same performance guard as stripTokenScopes', with the same
    // proof: [^{}]+ cannot cross a brace, so every start inside one brace-free run reaches the
    // same '{' and the same body — all succeed or all fail — and the leftmost, which the
    // engine returns, is the run's first character (offset 0 or just after a brace). Unpinned,
    // a run with no '{' after it (stripped comments trailing the last rule) was rescanned from
    // every offset: O(run^2), 2 000 comment lines took ~2 s and 8 000 ~38 s, all of it here.
    const ruleRe = /(?<![^{}])([^{}]+)\{([^{}]*)\}/g;
    while ((m = ruleRe.exec(css))) {
      const selector = m[1].trim();
      if (selector.startsWith('@')) continue;
      if (!/(^|[^\w-])h[1-6]([^\w-]|$)/.test(selector) && !/display/i.test(selector)) continue;
      const fontM = m[2].match(/font-family\s*:\s*([^;]+)/);
      if (!fontM) continue;
      let value = fontM[1].trim();
      const varM = value.match(/^var\(\s*(--[\w-]+)/);
      if (varM && defs[varM[1]]) value = defs[varM[1]];
      const first = firstFamily(value);
      if (first && BANNED_DISPLAY_FONTS.includes(first) && !flagged.has(first)) {
        flagged.add(first);
        add('WARN', 'banned-fonts', rel(f.abs), `"${selector}" uses "${first}" as first family — ${FONT_WARN_TEXT}`);
      }
    }
  }
}

// WCAG helpers — hue's, verbatim.
function luminance(hex) {
  let c = hex.replace('#', '');
  if (c.length === 3) c = c.split('').map((x) => x + x).join('');
  c = c.slice(0, 6);
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const hexOf = (val) => {
  if (typeof val !== 'string') return null;
  const m = val.match(/#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?\b/);
  return m ? m[0] : null;
};

function checkContrast(lock, lockLabel) {
  const modes = lock.tokens?.colors;
  if (!modes || typeof modes !== 'object') {
    add('WARN', 'contrast', lockLabel, 'tokens.colors not found — contrast check skipped');
    return;
  }
  for (const mode of ['light', 'dark']) {
    const colors = modes[mode];
    if (!colors || typeof colors !== 'object') continue; // only modes present in the lock
    const bg = hexOf(colors.background);
    if (!bg) {
      add('WARN', 'contrast', lockLabel, `${mode}.background missing or not a resolvable hex — mode skipped`);
      continue;
    }
    const pairs = [
      { key: 'text1', min: 4.5, level: 'ERROR', label: 'body-text minimum 4.5:1' },
      { key: 'text2', min: 3.0, level: 'WARN', label: 'secondary/large-text minimum 3:1' },
    ];
    for (const { key, min, level, label } of pairs) {
      const fg = hexOf(colors[key]);
      if (!fg) {
        add('WARN', 'contrast', lockLabel, `${mode}.${key} missing or not a resolvable hex — pair skipped`);
        continue;
      }
      const r = contrastRatio(fg, bg);
      if (r < min) {
        add(level, 'contrast', lockLabel, `${mode}: ${key} ${fg} on background ${bg} = ${r.toFixed(2)}:1 — below ${label}`);
      }
    }
  }
}

function checkTransitionAll(files, rel) {
  for (const f of files) {
    const cssTexts = f.ext === '.css' ? [{ css: stripCssComments(f.content), offset: 0 }]
      : f.ext === '.html' ? styleBlocks(f.content).map((b) => ({ css: stripCssComments(b.css), offset: b.offset }))
      : [];
    for (const { css, offset } of cssTexts) {
      let m;
      const tRe = /transition(?:-property)?\s*:\s*all\b/gi;
      while ((m = tRe.exec(css))) {
        add('ERROR', 'transition-all', rel(f.abs),
          `"${m[0].replace(/\s+/g, ' ')}" — never animate 'all'; list the exact properties`, lineOf(f.content, offset + m.index));
      }
      const wRe = /will-change\s*:\s*([^;{}]+)/gi;
      while ((m = wRe.exec(css))) {
        const bad = m[1].split(',').map((v) => v.trim().toLowerCase()).filter((v) => v && !WILL_CHANGE_ALLOWED.has(v));
        if (bad.length) {
          add('ERROR', 'transition-all', rel(f.abs),
            `will-change: ${m[1].trim()} — only transform/opacity/filter/clip-path are allowed (found: ${bad.join(', ')})`,
            lineOf(f.content, offset + m.index));
        }
      }
    }
    if (JSY_EXTS.has(f.ext)) { // JSX style objects: transition: 'all …', willChange: 'left'
      let m;
      const jsT = /transition\s*:\s*['"`]?\s*all\b/g;
      while ((m = jsT.exec(f.content))) {
        add('ERROR', 'transition-all', rel(f.abs),
          `transition set to 'all' in a style object — never animate 'all'`, lineOf(f.content, m.index));
      }
      const jsW = /willChange\s*:\s*(['"`])([^'"`]+)\1/g;
      while ((m = jsW.exec(f.content))) {
        const bad = m[2].split(',').map((v) => v.trim().toLowerCase()).filter((v) => v && !WILL_CHANGE_ALLOWED.has(v));
        if (bad.length) {
          add('ERROR', 'transition-all', rel(f.abs),
            `willChange: "${m[2]}" — only transform/opacity/filter/clip-path are allowed`, lineOf(f.content, m.index));
        }
      }
    }
    // Tailwind bare `transition` (property set defaults) and `transition-all`
    let m;
    const classRe = /\bclass(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    const flagged = new Set();
    while ((m = classRe.exec(f.content))) {
      for (const tok of (m[1] ?? m[2] ?? '').split(/\s+/)) {
        if ((tok === 'transition' || tok === 'transition-all') && !flagged.has(tok)) {
          flagged.add(tok);
          add('ERROR', 'transition-all', rel(f.abs),
            `Tailwind "${tok}" class — use scoped transition-[colors|opacity|transform] utilities, never a blanket transition`,
            lineOf(f.content, m.index));
        }
      }
    }
  }
}

// ---------------------------------------------------------------- a11y (semantic · keyboard · motion)
//
// The mechanical half of an accessibility review. Contrast is NOT here — it is its own
// section, computed on lock tokens (checkContrast). These are the WCAG failures a static
// scan can prove from source without a browser or a judgment call:
//   semantic  heading-order jumps · <img> with no alt · unlabelled field · positive tabindex ·
//             control with no accessible name
//   keyboard  interactive source with no :focus-visible rule · outline removed with no replacement
//   motion    transition/animation with no prefers-reduced-motion guard — WARN, advisory
//             only: how much movement is too much is a judgment call, so it reports and
//             lets the author decide instead of blocking a screen over a 150ms fade
//
// Everything a static scan CANNOT decide is deliberately absent: whether alt text is
// meaningful, whether focus order matches visual order, whether an error message says what
// to do. Those stay in the human pass (references/... and the KB's accessibility file).
// A green a11y section means "no mechanical defect found", never "accessible".

// Blank out non-content regions but keep byte offsets, so lineOf() stays accurate.
const blankNonContent = (html) => stripHtmlComments(html)
  .replace(/<head[\s>][\s\S]*?<\/head>/gi, spaceFill)
  .replace(/<script[\s\S]*?<\/script>/gi, spaceFill)
  .replace(/<style[\s\S]*?<\/style>/gi, spaceFill);

function tagAttr(tag, name) { // '' when present-but-empty, null when absent
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : null;
}
const hasAccessibleNameAttr = (tag) =>
  ['aria-label', 'aria-labelledby', 'title'].some((a) => (tagAttr(tag, a) ?? '').trim() !== '');

function checkA11y(files, htmlFiles, rel) {
  // CSS evidence is pooled across the scanned set: a screen may keep its focus and
  // reduced-motion rules in a sibling stylesheet rather than its own <style> block.
  const cssOf = (f) => f.ext === '.css' ? [{ css: stripCssComments(f.content), offset: 0 }]
    : f.ext === '.html' ? styleBlocks(f.content).map((b) => ({ css: stripCssComments(b.css), offset: b.offset }))
    : [];
  // Pooling is scoped, not global. A rule in a SHARED stylesheet legitimately covers every
  // screen that could link it, so .css evidence counts for all files. A rule inside ONE html
  // file's own <style> block covers only that file — pooling those made a single guard mute
  // the rule for every other screen in the directory, so a run could go from 45 warnings to 37
  // on one added guard and read as seven fixes. It also hid a screen that genuinely animates
  // under prefers-reduced-motion and had no guard at all.
  // A stylesheet only vouches for a screen that actually LINKS it. Counting every .css in
  // the scanned set was the same blindness as pooling, merely narrower: a guard appended to
  // an orphan stylesheet no screen references silenced the gate for all of them. Evidence has
  // to reach the file it excuses.
  const FOCUS_VISIBLE = /:focus-visible\b/;
  const REDUCED_MOTION = /@media[^{]*prefers-reduced-motion/i;
  const cssFiles = files.filter((f) => f.ext === '.css');
  // Memoised: cssOf re-parses the whole file, and these are called once per finding, not once
  // per file. Recomputing made a 392 KB file with many `outline: none` rules ~30x slower —
  // the same shape of bug as the regex this file just had removed.
  const ownCssMemo = new Map();
  const ownCss = (f) => {
    if (!ownCssMemo.has(f.abs)) ownCssMemo.set(f.abs, cssOf(f).map((b) => b.css).join('\n'));
    return ownCssMemo.get(f.abs);
  };
  const linkedCssMemo = new Map();
  const linkedCss = (f) => {
    if (!linkedCssMemo.has(f.abs)) {
      let text = '';
      if (f.ext !== '.css' && cssFiles.length) {
        const hrefs = [...f.content.matchAll(/<link\b[^>]*\bhref\s*=\s*["']([^"'?#]+\.css)/gi)]
          .map((m) => m[1].replace(/^\.?\//, ''));
        if (hrefs.length) {
          text = cssFiles.filter((c) => hrefs.some((h) => c.abs.endsWith(h)))
            .map((c) => ownCss(c)).join('\n');
        }
      }
      linkedCssMemo.set(f.abs, text);
    }
    return linkedCssMemo.get(f.abs);
  };
  // Cache the VERDICT, not the text. These are asked once per finding, so returning a freshly
  // concatenated copy of a file's whole CSS each time is O(filesize) per finding — the same
  // trap the memo above avoids one level down.
  const verdict = (memo, re) => (f) => {
    if (!memo.has(f.abs)) memo.set(f.abs, re.test(ownCss(f)) || re.test(linkedCss(f)));
    return memo.get(f.abs);
  };
  const hasFocusVisibleFor = verdict(new Map(), FOCUS_VISIBLE);
  const hasReducedMotionGuardFor = verdict(new Map(), REDUCED_MOTION);

  // ---- keyboard: outline removed with nothing put back (any source file)
  for (const f of files) {
    for (const { css, offset } of cssOf(f)) {
      let m;
      const re = /outline\s*:\s*(none|0)(?![\w.%-])/gi;
      while ((m = re.exec(css))) {
        if (hasFocusVisibleFor(f)) continue; // replacement in a shared stylesheet, or in this file
        add('ERROR', 'a11y', rel(f.abs),
          `"outline: ${m[1]}" with no :focus-visible rule anywhere in the source — keyboard users lose the focus indicator (WCAG 2.4.7)`,
          lineOf(f.content, offset + m.index));
      }
    }
  }

  // ---- motion: advisory only, deliberately NOT blocking.
  // Every other check here is a defect with one correct fix. This one is a judgment call:
  // whether a given motion needs a reduced variant depends on how much it moves and how
  // often it fires, which source alone cannot decide. Blocking on it would stop prototypes
  // over a 150ms fade, so it reports and lets the author decide. WCAG 2.3.3 still wants the
  // variant; the gate just does not hold the screen hostage for it.
  {
    for (const f of files) {
      if (hasReducedMotionGuardFor(f)) continue;
      let reported = false;
      for (const { css, offset } of cssOf(f)) {
        let m;
        // a duration token proves it actually animates; `transition: none` does not match. An
        // animation tied to scrolling has none: its timeline proves it (in @supports it is a question)
        const re = /\b(transition(?:-duration)?|animation(?:-duration)?)\s*:\s*([^;{}]*?\d*\.?\d+m?s\b[^;{}]*)|(?<!\(\s*)\b(animation-timeline)\s*:\s*(?!\s*(?:none|auto)\b)([^;{}]+)/gi;
        while ((m = re.exec(css)) && !reported) {
          reported = true;
          add('WARN', 'a11y', rel(f.abs),
            `something on this screen moves ("${m[1] ?? m[3]}: ${(m[2] ?? m[4]).trim().replace(/\s+/g, ' ')}") and the source has no @media (prefers-reduced-motion: reduce) block — advisory, not blocking: for full WCAG 2.3.3 compliance, offer a version with less movement`,
            lineOf(f.content, offset + m.index));
        }
      }
    }
  }

  for (const f of htmlFiles) {
    const body = blankNonContent(f.content);
    const at = (i) => lineOf(f.content, i);
    let m;

    // ---- semantic: heading order may descend freely but only ascend one level at a time
    let prevLevel = 0;
    const hRe = /<h([1-6])\b/gi;
    while ((m = hRe.exec(body))) {
      const level = Number(m[1]);
      if (prevLevel && level > prevLevel + 1) {
        add('ERROR', 'a11y', rel(f.abs),
          `heading jumps h${prevLevel} to h${level} — screen-reader users navigate by this outline, so levels cannot be skipped (WCAG 1.3.1)`, at(m.index));
      }
      prevLevel = level;
    }

    // ---- semantic: every <img> declares alt (alt="" is the legitimate decorative marker)
    const imgRe = /<img\b[^>]*>/gi;
    while ((m = imgRe.exec(body))) {
      if (tagAttr(m[0], 'alt') === null) {
        add('ERROR', 'a11y', rel(f.abs),
          `<img> has no alt attribute — use alt="…" for meaningful images or alt="" for decorative ones (WCAG 1.1.1)`, at(m.index));
      }
    }

    // ---- semantic: positive tabindex
    const tabRe = /\btabindex\s*=\s*["']?(\d+)/gi;
    while ((m = tabRe.exec(body))) {
      if (Number(m[1]) > 0) {
        add('ERROR', 'a11y', rel(f.abs),
          `tabindex="${m[1]}" — positive values reorder the whole document's tab sequence; use 0 or restructure the DOM (WCAG 2.4.3)`, at(m.index));
      }
    }

    // ---- semantic: every field carries a name
    const labelFor = new Set();
    const forRe = /<label\b[^>]*\bfor\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
    while ((m = forRe.exec(body))) labelFor.add((m[1] ?? m[2] ?? m[3] ?? '').trim());
    const labelSpans = [];
    const wrapRe = /<label\b[^>]*>[\s\S]*?<\/label>/gi;
    while ((m = wrapRe.exec(body))) labelSpans.push([m.index, m.index + m[0].length]);
    const wrapped = (i) => labelSpans.some(([a, b]) => i >= a && i < b);

    const SELF_NAMING = new Set(['hidden', 'submit', 'button', 'reset']);
    const fieldRe = /<(input|select|textarea)\b[^>]*>/gi;
    while ((m = fieldRe.exec(body))) {
      const tag = m[0];
      if (m[1].toLowerCase() === 'input') {
        const type = (tagAttr(tag, 'type') ?? 'text').trim().toLowerCase();
        if (SELF_NAMING.has(type)) continue; // value/content supplies the name
        if (type === 'image') { // named by alt, same rule as <img>
          if (tagAttr(tag, 'alt') === null && !hasAccessibleNameAttr(tag)) {
            add('ERROR', 'a11y', rel(f.abs),
              `<input type="image"> has no alt attribute — it is a control and needs a name (WCAG 1.1.1)`, at(m.index));
          }
          continue;
        }
      }
      const id = (tagAttr(tag, 'id') ?? '').trim();
      if ((id && labelFor.has(id)) || hasAccessibleNameAttr(tag) || wrapped(m.index)) continue;
      add('ERROR', 'a11y', rel(f.abs),
        `<${m[1].toLowerCase()}> has no label — needs <label for="…">, a wrapping <label>, or aria-label; a placeholder is not a label (WCAG 3.3.2)`, at(m.index));
    }

    // ---- semantic: controls with no accessible name (icon-only buttons and links)
    const ctlRe = /<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    while ((m = ctlRe.exec(body))) {
      const [tag, attrs, inner] = [m[1].toLowerCase(), m[2], m[3]];
      if (tag === 'a' && tagAttr('<a' + attrs + '>', 'href') === null) continue; // not a control
      const text = decodeEntities(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      if (text) continue;
      const openTag = '<' + tag + attrs + '>';
      if (hasAccessibleNameAttr(openTag)) continue;
      const img = inner.match(/<img\b[^>]*>/i);
      if (img && (tagAttr(img[0], 'alt') ?? '').trim() !== '') continue; // named by its image
      add('ERROR', 'a11y', rel(f.abs),
        `<${tag}> has no accessible name — an icon-only control needs aria-label or visually-hidden text (WCAG 4.1.2)`,
        at(m.index));
    }

    // ---- keyboard: interactive markup obliges a visible focus style
    const interactive = /<(?:button|select|textarea)\b/i.test(body)
      || /<a\b[^>]*\bhref\s*=/i.test(body)
      || /<input\b(?![^>]*\btype\s*=\s*["']?hidden\b)/i.test(body)
      || /\btabindex\s*=/i.test(body);
    if (interactive && !hasFocusVisibleFor(f)) {
      add('ERROR', 'a11y', rel(f.abs),
        `interactive elements but no :focus-visible rule in this file or a shared stylesheet — every control needs a visible keyboard focus style (WCAG 2.4.7)`, 1);
    }
  }
}

// Optional top-level lock.forbidden = { fontFamilies: [], hexColors: [] } — explicit
// adjacent-brand substitutes (the near-miss font or palette a generator reaches for when
// the real one is unavailable). Absent → silent, no finding of any level.
function checkForbiddenSubstitutes(lock, files, rel) {
  const forbidden = lock.forbidden;
  if (!forbidden || typeof forbidden !== 'object' || Array.isArray(forbidden)) return;
  const families = (Array.isArray(forbidden.fontFamilies) ? forbidden.fontFamilies : [])
    .filter((v) => typeof v === 'string' && v.trim().length > 0);
  const hexIndex = new Map(); // normalized 6/8-digit hex → value as written in the lock
  for (const h of Array.isArray(forbidden.hexColors) ? forbidden.hexColors : []) {
    const n = normalizeHex(h);
    if (n) hexIndex.set(n, String(h));
  }
  if (families.length === 0 && hexIndex.size === 0) return;
  const famMatchers = families.map((name) => ({
    name,
    // whole word, case-insensitive; internal whitespace flexible ("Space  Grotesk" still hits)
    re: new RegExp(`(?<![\\w-])${escapeRe(name.trim()).replace(/\s+/g, '\\s+')}(?![\\w-])`, 'gi'),
  }));
  for (const f of files) {
    // Comments stripped first (spaceFill keeps line numbers) — commented-out code is not a substitution.
    let buf;
    if (f.ext === '.css') buf = stripCssComments(f.content);
    else if (f.ext === '.html') buf = stripCssComments(stripHtmlComments(f.content));
    else buf = stripJsComments(f.content);
    for (const { name, re } of famMatchers) {
      re.lastIndex = 0;
      let m; let count = 0; let firstIdx = -1;
      while ((m = re.exec(buf))) { count += 1; if (firstIdx === -1) firstIdx = m.index; }
      if (count > 0) {
        add('ERROR', 'forbidden-substitutes', rel(f.abs),
          `font family "${name}" (${count}x) is a plausible adjacent-brand substitute — banned by lock.forbidden`,
          lineOf(buf, firstIdx));
      }
    }
    if (hexIndex.size > 0) {
      const grouped = new Map(); // normalized → { count, firstIdx, raw }
      let m;
      const hexRe = /#([0-9a-fA-F]{3,8})(?![0-9a-zA-Z_-])/g;
      while ((m = hexRe.exec(buf))) {
        const n = normalizeHex(m[1]);
        if (!n || !hexIndex.has(n)) continue;
        const g = grouped.get(n) ?? { count: 0, firstIdx: m.index, raw: m[0] };
        g.count += 1;
        grouped.set(n, g);
      }
      for (const [n, g] of grouped) {
        add('ERROR', 'forbidden-substitutes', rel(f.abs),
          `color ${g.raw} (${g.count}x, matches lock.forbidden.hexColors "${hexIndex.get(n)}") is a plausible adjacent-brand substitute — banned by lock.forbidden`,
          lineOf(buf, g.firstIdx));
      }
    }
  }
}

// ---------------------------------------------------------------- shared readers for the five sections below
//
// raw-motion, tabular-nums, text-wrap, radius-arithmetic and scheme-mixing read CSS and markup
// through the same primitives the sections above use (styleBlocks, the comment strippers,
// stripTokenScopes, blankNonContent, decodeEntities). What follows only packages them: one open-tag
// walk with an attribute reader, and a flat rule reader. It is not a second CSS parser.

// Index just past the '}' that closes the JSX expression opening at s[i] === '{', or -1 when it
// never closes. Nested braces are counted, and quoted or template strings inside are skipped whole,
// so a '}' or '>' in a string, an arrow `=>`, or a `style={{ … }}` object never ends it early.
function skipBraces(s, i) {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === '"' || c === "'" || c === '`') {
      j += 1;
      while (j < s.length && s[j] !== c) j += s[j] === '\\' ? 2 : 1;
      if (j >= s.length) return -1;
      continue;
    }
    if (c === '{') depth += 1;
    else if (c === '}') { depth -= 1; if (depth === 0) return j + 1; }
  }
  return -1;
}

// The open tags in a text, in order: [{ index, tag }]. Quote-aware: a '>' inside a quoted
// attribute value does not end the tag. In JSX source (jsx = true) a `{…}` expression is skipped
// whole with skipBraces, so `onClick={() => go()}` or `style={{ padding: 8 }}` before another
// attribute does not end the tag at its '>' or '}' (a tag inside such an expression is not
// visited). Text content and escaped samples (&lt;section …&gt;) are never tags, so nothing in
// them reads as an attribute. A tag whose quote or brace never closes is not a tag. With `cap`,
// a tag is looked for in that many characters from its "<" and no further: in script a "<name"
// is as often a comparison as a tag, and one with no ">" after it must cost the cap, not the
// rest of the file (MEASURED: 20,000 lines of `if (a <b && c) x();` took 22 s without it).
function openTagsOf(text, jsx, cap = 0) {
  const out = [];
  const startRe = /<[a-zA-Z][\w:.-]*/g;
  let m;
  while ((m = startRe.exec(text))) {
    const s = cap ? text.slice(m.index, m.index + cap) : text; // the offsets below are in s
    const from = cap ? 0 : m.index;
    let j = from + m[0].length;
    let end = -1;
    while (j < s.length) {
      const c = s[j];
      if (c === '"' || c === "'") {
        const k = s.indexOf(c, j + 1);
        if (k === -1) break;
        j = k + 1;
        continue;
      }
      if (jsx && c === '{') {
        const k = skipBraces(s, j);
        if (k === -1) break;
        j = k;
        continue;
      }
      if (c === '>') { end = j + 1; break; }
      j += 1;
    }
    if (end === -1) continue;
    out.push({ index: m.index, tag: s.slice(from, end) });
    startRe.lastIndex = m.index + end - from;
  }
  return out;
}

// Attributes of one open tag, read left to right so each value is consumed with its name: a
// `data-theme="dark"` written INSIDE another attribute's value (title='… data-theme="dark"') is
// part of that value and never reads as an attribute. Map lower-case name → { value, offset },
// offset = where the value starts inside the tag (-1 for a bare attribute; for line numbers). A
// JSX `{…}` value is read whole with skipBraces and keeps its inner text. Attributes must be
// separated by whitespace; reading stops at the first thing that is not one. Unlike tagAttr
// (whose \bname= also matches inside values and inside data-name=), this is safe for a verdict.
function attributesOf(openTag) {
  const out = new Map();
  const head = openTag.match(/^<[a-zA-Z][\w:.-]*/);
  if (!head) return out;
  const n = openTag.length;
  const skipWs = (k) => { while (k < n && /\s/.test(openTag[k])) k += 1; return k; };
  let i = head[0].length;
  while (i < n) {
    const afterWs = skipWs(i);
    if (afterWs === i) break;
    const nameRe = /[^\s"'<>/={}]+/y;
    nameRe.lastIndex = afterWs;
    const nameM = nameRe.exec(openTag);
    if (!nameM) break;
    i = nameRe.lastIndex;
    let value = '';
    let offset = -1;
    let k = skipWs(i);
    if (openTag[k] === '=') {
      k = skipWs(k + 1);
      const c = openTag[k];
      if (c === '"' || c === "'") {
        const e = openTag.indexOf(c, k + 1);
        if (e === -1) break;
        value = openTag.slice(k + 1, e); offset = k + 1; i = e + 1;
      } else if (c === '{') {
        const e = skipBraces(openTag, k);
        if (e === -1) break;
        value = openTag.slice(k + 1, e - 1); offset = k + 1; i = e;
      } else {
        const u = /[^\s"'=<>`]+/y;
        u.lastIndex = k;
        const um = u.exec(openTag);
        if (!um) break;
        value = um[0]; offset = k; i = u.lastIndex;
      }
    }
    const name = nameM[0].toLowerCase();
    if (!out.has(name)) out.set(name, { value, offset });
  }
  return out;
}

// Declaration text a file carries OUTSIDE token scopes: a .css file whole, an html file's <style>
// blocks and the style attributes of its tags (read with attributesOf, so a style="…" quoted in
// prose or inside another attribute is not a declaration). This is the reach checkSpacing has,
// with the stripping checkRawHex applies, so a value inside :root or [data-theme] is a definition
// and never a finding. HTML comments are blanked first (spaceFill keeps offsets), so commented-out
// rules and tags are not read. `offset` maps a match back into f.content for lineOf.
function declarationTexts(f) {
  if (f.ext === '.css') return [{ css: stripTokenScopes(stripCssComments(f.content)), offset: 0 }];
  if (f.ext !== '.html') return [];
  const html = stripHtmlComments(f.content);
  const out = styleBlocks(html).map((b) => ({ css: stripTokenScopes(stripCssComments(b.css)), offset: b.offset }));
  const tagsOnly = html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, spaceFill); // a tag inside JS/CSS text is not markup
  for (const t of openTagsOf(tagsOnly, false)) {
    const s = attributesOf(t.tag).get('style');
    if (s && s.offset >= 0 && s.value.trim()) out.push({ css: s.value, offset: t.index + s.offset });
  }
  return out;
}

// var(...) blanked to spaces (one level of nested parens, e.g. a calc() fallback), so a value
// read through a custom property is never mistaken for a literal. The fallback inside var() is
// blanked with it: it only applies when the property is undefined, which css-vars reports.
const blankVars = (v) => v.replace(/var\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g, spaceFill);

// The stylesheets one html file links (<link> tags, read with attributesOf). A link counts only
// when its rel tokens include "stylesheet" and not "alternate": a preload (whatever its href ends
// in) is never applied, and an alternate stylesheet is off until the reader opts in. Each resolves
// to a scanned .css file: the path relative to the screen first, else a11y's rule (a scanned file
// whose path ends with the href). `unread` holds { href, index, data } for every counted link no
// scanned file answers to: a data: URL, remote, or outside --src (index = the <link> tag's offset,
// for a line number).
function linkedStylesheets(f, cssFiles) {
  const sheets = [];
  const unread = [];
  for (const t of stripHtmlComments(f.content).matchAll(/<link\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)) {
    const attrs = attributesOf(t[0]);
    const href = (attrs.get('href')?.value ?? '').trim();
    if (!href) continue;
    const path = href.replace(/[?#][\s\S]*$/, '');
    const rels = (attrs.get('rel')?.value ?? '').toLowerCase().split(/\s+/);
    if (!rels.includes('stylesheet') || rels.includes('alternate')) continue;
    let hit = null;
    if (!/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) {
      const exact = resolve(dirname(f.abs), path);
      const tail = path.replace(/^\.?\//, '');
      hit = cssFiles.find((c) => c.abs === exact) ?? cssFiles.find((c) => tail && c.abs.endsWith(tail)) ?? null;
    }
    if (hit) { if (!sheets.includes(hit)) sheets.push(hit); } else unread.push({ href, index: t.index, data: /^data:/i.test(href) });
  }
  return { sheets, unread };
}

// The CSS that can style one html file: its own <style> blocks plus every scanned stylesheet it
// links. The evidence rule is a11y's (a stylesheet vouches only for a screen that links it), so
// an orphan stylesheet cannot excuse a screen it never reaches.
function cssReaching(f, cssFiles) {
  const own = styleBlocks(stripHtmlComments(f.content)).map((b) => stripCssComments(b.css));
  const linked = linkedStylesheets(f, cssFiles).sheets.map((c) => stripCssComments(c.content));
  return [...own, ...linked].join('\n');
}

// Flat rules { selector, body, index }, nested @media bodies included (the inner rule matches on
// its own); index = where the selector starts in `css`. The pinned rule regex is checkBannedFonts',
// for the same performance reason.
function cssRules(css) {
  const out = [];
  const re = /(?<![^{}])([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    const selector = m[1].trim();
    if (!selector.startsWith('@')) out.push({ selector, body: m[2], index: m.index + m[1].length - m[1].trimStart().length });
  }
  return out;
}

// A rule body (or a style attribute) as [{ prop, value }]: split on ';', property name before the
// first ':'. A property is matched by NAME, so `font-family: "text-wrap: balance"` is a
// font-family declaration and vouches for nothing.
const declsOf = (body) => body.split(';').map((d) => {
  const i = d.indexOf(':');
  return i === -1 ? null : { prop: d.slice(0, i).trim().toLowerCase(), value: d.slice(i + 1).trim() };
}).filter(Boolean);

// Split on a separator character at nesting depth 0 (outside (...) and [...]).
function splitTopLevel(s, sepRe) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const c of s) {
    if (c === '(' || c === '[') depth += 1;
    else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
    if (depth === 0 && sepRe.test(c)) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}
const selectorList = (sel) => splitTopLevel(sel, /,/);
// The subject compound: the last compound of a complex selector (`.ledger td.num` → `td.num`).
// The ancestor part is NOT checked, so `.other-table td` vouches for every table's cells. That is
// the lenient side on purpose: a WARN that fires on correct code teaches people to ignore it.
const subjectCompound = (complex) => splitTopLevel(complex, /[\s>+~]/).at(-1) ?? '';
// font-variant-numeric and text-wrap are both inherited, so a rule on the document root reaches
// every element.
const isGlobalCompound = (c) => /^(?:html|body|\*|:root)(?![\w-])/i.test(c);

// The parts of an element a compound selector can test, read with attributesOf:
// { tag, classes, id, attrs (names), style (the style attribute's text, or null) }.
function elementOf(openTag) {
  const tag = (openTag.match(/^<([a-zA-Z][\w-]*)/)?.[1] ?? '').toLowerCase();
  const a = attributesOf(openTag);
  const classes = new Set((a.get('class')?.value ?? '').split(/\s+/).filter(Boolean));
  const id = (a.get('id')?.value ?? '').trim();
  return { tag, classes, id, attrs: new Set(a.keys()), style: a.get('style')?.value ?? null };
}

// Does one compound selector match the element? Resolved: a type, .class, #id and [attr]
// (presence only, the value is not compared), and :is()/:where() alternatives. Every other
// pseudo-class (:hover, :nth-child(2), :not(...)) is dropped, which again errs toward "reaches":
// `td:nth-child(3) { tabular-nums }` is the usual way to set one column, and the gate cannot
// evaluate which column a cell sits in.
function compoundMatches(compound, el) {
  let c = compound.replace(/::[\w-]+(?:\([^)]*\))?/g, '');
  const alternatives = [];
  c = c.replace(/:(?:is|where|matches|any|-webkit-any)\(((?:[^()]|\([^()]*\))*)\)/gi, (_, inner) => {
    alternatives.push(selectorList(inner).map(subjectCompound));
    return '';
  });
  c = c.replace(/:[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?/g, '');
  const attrNames = [...c.matchAll(/\[\s*([\w:-]+)/g)].map((m) => m[1].toLowerCase());
  c = c.replace(/\[[^\]]*\]/g, '');
  const tag = c.match(/^([a-zA-Z][\w-]*|\*)/)?.[1];
  const classes = [...c.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
  const ids = [...c.matchAll(/#([\w-]+)/g)].map((m) => m[1]);
  // Nothing left to test (a bare :hover, say) is not evidence about this element.
  if (!tag && classes.length === 0 && ids.length === 0 && attrNames.length === 0 && alternatives.length === 0) return false;
  if (tag && tag !== '*' && tag.toLowerCase() !== el.tag) return false;
  if (classes.some((k) => !el.classes.has(k))) return false;
  if (ids.some((k) => k !== el.id)) return false;
  if (attrNames.some((k) => !el.attrs.has(k))) return false;
  return alternatives.every((alts) => alts.some((a) => compoundMatches(a, el)));
}

// `reaches(el)`: does any rule whose declarations satisfy `ok` style the element (its subject
// compound matches, or it sits on the document root and the property inherits), or does the
// element's own style attribute satisfy `ok`? `@media print` blocks are blanked first: a rule
// that only applies on paper does not style the screen.
function reachingRules(css, ok) {
  const screenCss = css.replace(/@media\s+(?:only\s+)?print\s*(?:and[^{,]*)?\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, spaceFill);
  const subjects = cssRules(screenCss).filter((r) => ok(declsOf(r.body)))
    .flatMap((r) => selectorList(r.selector).map(subjectCompound));
  return (el) => (el.style !== null && ok(declsOf(el.style)))
    || subjects.some((s) => isGlobalCompound(s) || compoundMatches(s, el));
}

const plainText = (html) => decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------- raw-motion
//
// Checks, outside :root/[data-theme] (the token scopes checkRawHex honours), in .css files,
// <style> blocks (@media, @supports and @keyframes bodies included) and style attributes:
//   * transition, animation and their -duration, -delay and -timing-function longhands. A literal
//     time (180ms, .2s) or a literal easing (cubic-bezier(), steps(), linear(), ease, ease-in,
//     ease-out, ease-in-out, linear, step-start, step-end) is a finding. In a shorthand the first
//     time of each comma-separated item is its duration and the second its delay; when the item
//     also reads a var() the position is unknown and the finding says "duration or delay".
//   * a custom property declared outside a token scope whose value holds such a literal
//     (`.btn { --d: 333ms }`). raw-hex reports `.btn { --c: #123456 }` the same way, with the same
//     message shape: a literal parked in a local variable is still a literal.
// Anything read through var() is not a finding, nor is text inside a quoted string
// (`--brand-font: "Linear Sans"`), nor a zero time (`0s`), which animates nothing. One finding per
// distinct value per file, listing every spelling of it (`.25s, 250ms`); the suggested rewrite
// replaces every occurrence in the declaration it shows and names the occurrences elsewhere. The suggestion names the lock's nearest
// duration token by absolute ms difference (both on a tie) or the easing token with the same
// value, and writes it out: the custom property to declare in :root and the declaration rewritten
// to read it (capture-figma emits --motion-<name> / --motion-ease-<name> into tokens.css for
// every tokens.motion entry, so the suggested custom property is the one that file declares).
//
// Cannot see: JS style objects and CSS-in-JS (the transition-all section reads those for `all`
// only), Tailwind duration-/ease- utilities, vendor-prefixed properties, and a rule whose
// selector list also names :root or [data-theme] (stripTokenScopes blanks the whole rule, the
// same limit raw-hex has).
//
// Level: ERROR when the lock declares tokens.motion (durationsMs and/or easings), the same class
// as a raw hex: a hand-typed value where the system has a named one. With no motion tokens the
// section has nothing to point to, so it reports ONE SKIP per run and enforces nothing; a
// lock-less ERROR would demand a token that does not exist. `transition: all 250ms` fires both
// here (the duration) and in transition-all (the property list). They are two faults, both kept.
function checkRawMotion(lock, files, rel) {
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const motion = lock.tokens?.motion;
  const durations = isObj(motion?.durationsMs)
    ? Object.entries(motion.durationsMs).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)) : [];
  const easings = isObj(motion?.easings)
    ? Object.entries(motion.easings).filter(([, v]) => typeof v === 'string' && v.trim() !== '') : [];
  if (durations.length === 0 && easings.length === 0) {
    add('SKIP', 'raw-motion', '(lock)',
      'lock declares no tokens.motion (durationsMs/easings) — raw-motion cannot name a token to use, so raw durations and easings are not enforced until motion tokens are declared');
    return;
  }
  const LOCK_CHANGE = 'derive it and add it to the lock plus a DECISIONS.md entry before using it';
  // "declare `--motion-fast: 150ms` in :root and write `transition: opacity var(--motion-fast)`".
  // Every occurrence of the value in that declaration is rewritten (`.25s, 250ms` both become the
  // var), so the declaration shown passes this section as written; occurrences elsewhere in the
  // file are named, not shown.
  const howTo = (varName, varValue, g) => {
    let v = g.value;
    for (const sp of [...g.spans].sort((a, b) => b.at - a.at)) v = `${v.slice(0, sp.at)}var(${varName})${v.slice(sp.at + sp.len)}`;
    const elsewhere = g.count > g.inFirst ? `; replace each other occurrence of ${[...g.spellings].join(', ')} in this file with var(${varName}) the same way` : '';
    return `declare \`${varName}: ${varValue}\` in :root and write \`${g.prop}: ${v}\`${elsewhere}`;
  };
  const timeSuggestion = (g) => {
    if (durations.length === 0) return `the lock declares no durations — ${LOCK_CHANGE} (tokens.motion.durationsMs)`;
    let best = Infinity;
    let names = [];
    for (const [name, v] of durations) {
      const d = Math.abs(v - g.ms);
      if (d < best) { best = d; names = [[name, v]]; } else if (d === best) names.push([name, v]);
    }
    const [name, v] = names[0];
    const also = names.length > 1 ? ` (equally near: ${names.slice(1).map(([n, x]) => `tokens.motion.durationsMs.${n} = ${x}ms`).join(', ')})` : '';
    const how = howTo(`--motion-${name}`, `${v}ms`, g);
    return best === 0
      ? `same value as tokens.motion.durationsMs.${name} — ${how}`
      : `nearest lock duration: tokens.motion.durationsMs.${name} = ${v}ms${also} — ${how}; if the design truly needs ${g.ms}ms, ${LOCK_CHANGE}`;
  };
  const norm = (s) => s.toLowerCase().replace(/\s+/g, '');
  const easingSuggestion = (g) => {
    if (easings.length === 0) return `the lock declares no easings — ${LOCK_CHANGE} (tokens.motion.easings)`;
    const match = easings.find(([, v]) => norm(v) === g.norm);
    if (match) return `same value as tokens.motion.easings.${match[0]} — ${howTo(`--motion-ease-${match[0]}`, match[1], g)}`;
    const [n0, v0] = easings[0];
    return `no lock easing matches — use one of ${easings.map(([n, v]) => `tokens.motion.easings.${n} (${v})`).join(', ')}, e.g. ${howTo(`--motion-ease-${n0}`, v0, g)}; or ${LOCK_CHANGE}`;
  };

  const DECL_RE = /(?<![\w-])((?:transition|animation)(?:-duration|-delay|-timing-function)?|--[\w-]+)\s*:\s*([^;{}]+)/gi;
  const TIME_RE = /(?<![\w.#-])(\d*\.?\d+)(ms|s)(?![\w-])/gi;
  const EASE_RE = /(?<![\w-])(cubic-bezier\([^)]*\)|steps\([^)]*\)|linear\([^)]*\)|ease-in-out|ease-in|ease-out|ease|linear|step-start|step-end)(?![\w(-])/gi;
  for (const f of files) {
    // key → { kind, ms|norm, spellings, count, prop, value, idx (first declaration), spans (every
    // equivalent literal in that declaration: same ms, or same normalized easing), inFirst }
    const grouped = new Map();
    for (const { css, offset } of declarationTexts(f)) {
      let m;
      DECL_RE.lastIndex = 0;
      while ((m = DECL_RE.exec(css))) {
        const prop = m[1].startsWith('--') ? m[1] : m[1].toLowerCase();
        const raw = m[2].replace(/\s+$/, '');
        // var() and quoted strings blanked (lengths kept): `--brand-font: "Linear Sans"` or
        // `--label: "5s left"` is text, not an easing or a duration.
        const value = blankVars(raw).replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, spaceFill);
        const idx = offset + m.index;
        const found = []; // { key, kind, literal, at, ms | norm }
        const isShorthand = prop === 'transition' || prop === 'animation';
        const timeKind = prop.endsWith('-duration') ? 'duration' : prop.endsWith('-delay') ? 'delay' : null;
        // Shorthand: the n-th time of each comma-separated item (commas at depth 0 only, so the
        // ones inside cubic-bezier()/steps() do not split) is duration, then delay.
        const itemStarts = [0];
        let depth = 0;
        for (let i = 0; i < value.length; i++) {
          const ch = value[i];
          if (ch === '(') depth += 1;
          else if (ch === ')') depth = Math.max(0, depth - 1);
          else if (ch === ',' && depth === 0) itemStarts.push(i + 1);
        }
        const nthInItem = new Map(); // item start → times seen so far
        let d;
        TIME_RE.lastIndex = 0;
        while ((d = TIME_RE.exec(value))) {
          const ms = parseFloat(d[1]) * (d[2].toLowerCase() === 's' ? 1000 : 1);
          let kind = timeKind ?? 'duration';
          if (isShorthand) {
            const start = itemStarts.filter((x) => x <= d.index).at(-1);
            const nth = (nthInItem.get(start) ?? 0) + 1;
            nthInItem.set(start, nth);
            kind = /var\(/i.test(raw.slice(start, d.index)) ? 'duration or delay' : nth === 1 ? 'duration' : 'delay';
          }
          if (ms === 0) continue;
          found.push({ key: `t:${kind}:${ms}`, kind, literal: `${d[1]}${d[2]}`, at: d.index, ms });
        }
        if (!timeKind) {
          EASE_RE.lastIndex = 0;
          while ((d = EASE_RE.exec(value))) {
            found.push({ key: `e:${norm(d[1])}`, kind: 'easing', literal: d[1], at: d.index, norm: norm(d[1]) });
          }
        }
        const same = (a, b) => (a.kind === 'easing') === (b.kind === 'easing') && (a.kind === 'easing' ? a.norm === b.norm : a.ms === b.ms);
        for (const h of found) {
          let g = grouped.get(h.key);
          if (!g) {
            g = { kind: h.kind, ms: h.ms, norm: h.norm, spellings: new Set(), count: 0, inFirst: 0, prop, value: raw, idx,
              spans: found.filter((x) => same(x, h)).map((x) => ({ at: x.at, len: x.literal.length })) };
            grouped.set(h.key, g);
          }
          g.count += 1;
          if (g.idx === idx) g.inFirst += 1;
          g.spellings.add(h.literal.replace(/\s+/g, ' '));
        }
      }
    }
    for (const g of grouped.values()) {
      add('ERROR', 'raw-motion', rel(f.abs),
        `raw ${g.kind} ${[...g.spellings].join(', ')} in "${g.prop}: ${g.value.trim().replace(/\s+/g, ' ')}" (${g.count}x) outside a token scope — motion values must come from tokens.motion`,
        lineOf(f.content, g.idx), g.kind === 'easing' ? easingSuggestion(g) : timeSuggestion(g));
    }
  }
}

// ---------------------------------------------------------------- tabular-nums
//
// Checks: every html <table> whose body cells are predominantly numeric (at least half of the
// non-empty <td> cells read as a number, money, a percentage or a date) needs each numeric cell
// reached by `font-variant-numeric: tabular-nums`, or by font-feature-settings naming "tnum" on
// ("tnum", "tnum" 1, "tnum" on; "tnum" 0 and "tnum" off switch it OFF and do not count). Reached
// means a rule's subject compound matches the cell, its row, its thead/tbody/tfoot, the table, an
// element inside the cell, or the document root (the property is inherited), or one of those
// carries the declaration in its own style attribute. Selector matching is by text: a type,
// .class, #id, [attr] and :is()/:where(); the ancestor part of a selector is not checked. Rules
// inside `@media print` do not count. One WARN per table, at the table's line.
//
// Cannot see: tables built from divs or ARIA grids, cells without a closing </td>, nested
// tables, inheritance from any other ancestor (a wrapper div), JSX/TSX markup, stylesheets the
// screen links that are not among the scanned files, and the cascade: a later rule that resets
// the cells to proportional-nums does not undo an earlier tabular-nums rule here.
//
// Level: WARN. Proportional digits in a column misalign, which is a craft defect, not a broken
// screen, and the resolution above is heuristic. The lock schema has no typography field for
// numerals, so the suggestion names a rule, not a token.
function checkTabularNums(htmlFiles, cssFiles, rel) {
  const isNumeric = (t) => {
    if (!/\d/.test(t)) return false;
    const s = t.replace(/[\s  ]/g, '')
      .replace(/^[A-Z]{3}|[A-Z]{3}$/g, '') // ISO currency code before or after the amount
      .replace(/[$€£¥₹¢+\-−–%.,:/'’()]/g, '')
      .replace(/[kKmMB]$/, '');
    return /^\d+$/.test(s);
  };
  const tnumOn = (decls) => decls.some((d) =>
    (d.prop === 'font-variant-numeric' && /(?<![\w-])tabular-nums(?![\w-])/i.test(d.value))
    || (d.prop === 'font-feature-settings' && /["']tnum["'](?!\s*(?:0|off)(?![\w.]))/i.test(d.value)));
  for (const f of htmlFiles) {
    const body = blankNonContent(f.content);
    if (!/<table\b/i.test(body)) continue;
    const reaches = reachingRules(cssReaching(f, cssFiles), tnumOn);
    const tableRe = /<table\b[^>]*>[\s\S]*?<\/table>/gi;
    let t;
    while ((t = tableRe.exec(body))) {
      const table = t[0];
      const tableOpen = table.match(/^<table\b[^>]*>/i)[0];
      if (reaches(elementOf(tableOpen))) continue;
      let nonEmpty = 0;
      let numeric = 0;
      let unreached = 0;
      // One pass over the table's row/section/cell open tags, remembering the current row and
      // section, so a cell's ancestors are known without rescanning the table per cell (which
      // made a long ledger quadratic).
      const lower = table.toLowerCase();
      const tagRe = /<(t(?:r|head|body|foot|d))\b[^>]*>/gi;
      let row = null;
      let group = null;
      let c;
      while ((c = tagRe.exec(table))) {
        const name = c[1].toLowerCase();
        if (name === 'tr') { row = c[0]; continue; }
        if (name !== 'td') { group = c[0]; continue; }
        const end = lower.indexOf('</td', tagRe.lastIndex);
        if (end === -1) continue; // no closing tag: not read (named in the header)
        const inner = table.slice(tagRe.lastIndex, end);
        const text = plainText(inner);
        if (!text) continue;
        nonEmpty += 1;
        if (!isNumeric(text)) continue;
        numeric += 1;
        const chain = [c[0], row, group, ...openTagsOf(inner, false).map((x) => x.tag)].filter(Boolean);
        if (!chain.some((tag) => reaches(elementOf(tag)))) unreached += 1;
      }
      if (numeric === 0 || numeric * 2 < nonEmpty || unreached === 0) continue;
      const attrs = attributesOf(tableOpen);
      const id = attrs.get('id')?.value;
      const cls = attrs.get('class')?.value;
      const name = id ? `<table id="${id}">` : cls ? `<table class="${cls}">` : '<table>';
      add('WARN', 'tabular-nums', rel(f.abs),
        `${name}: ${numeric} of ${nonEmpty} body cells are numeric and ${unreached} of them ${unreached === 1 ? 'is' : 'are'} reached by no font-variant-numeric: tabular-nums rule — proportional digits misalign in a column (resolved statically: the cell, its row/section/table, an element inside it, their style attributes, or html/body/:root/*; other ancestors are not resolved)`,
        lineOf(f.content, t.index),
        'td.numeric { font-variant-numeric: tabular-nums } on the numeric cells, or the same declaration on the table (the lock schema has no typography field for numerals, so there is no token to name)');
    }
  }
}

// ---------------------------------------------------------------- text-wrap
//
// Checks: in each html file, every <h1>/<h2>/<h3> of three or more words must be reached by a
// `text-wrap` or `text-wrap-style` declaration whose value is balance or pretty. Reached uses the
// same matcher as tabular-nums: `h1`, `h1, h2, h3`, a class on the heading, `:is(h1,h2,h3)`, the
// document root (text-wrap is inherited), or the heading's own style attribute; `@media print`
// rules do not count. One WARN per file, naming the first unreached heading.
//
// Headings of one or two words are exempt, and that is exact rather than a threshold: wrapped,
// they break one word per line whatever text-wrap says, so the property cannot change them. Words
// joined by a no-break space (&nbsp;) count as one word for the same reason. (The certified-good
// golden fixture's only heading is two words and sets no text-wrap.)
//
// Cannot see: inheritance from any ancestor other than the root (a `header { text-wrap }`), JSX/
// TSX markup, headings built from divs with role="heading", h4-h6, stylesheets the screen links
// that are not among the scanned files, `white-space: nowrap` (such a heading cannot wrap, but it
// still needs a text-wrap rule here), and whether a heading actually wraps at the rendered width.
//
// Level: WARN. A ragged heading is a typographic defect the render still shows correctly, and
// whether it wraps at all depends on width and copy the static gate does not know.
function checkTextWrap(htmlFiles, cssFiles, rel) {
  const wrapOn = (decls) => decls.some((d) =>
    (d.prop === 'text-wrap' || d.prop === 'text-wrap-style') && /(?<![\w-])(?:balance|pretty)(?![\w-])/i.test(d.value));
  // Words as a line breaker sees them: a no-break space (entity or character) joins, it does not
  // separate. decodeEntities turns &nbsp; into a plain space, so it is pinned to U+00A0 first, and
  // the split is on breaking whitespace only (\s would include U+00A0).
  const words = (inner) => decodeEntities(inner.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;|&#x0*a0;/gi, ' '))
    .split(/[ \t\n\r\f\v]+/).filter((w) => w.replace(/ /g, '') !== '').length;
  for (const f of htmlFiles) {
    const body = blankNonContent(f.content);
    const heads = [...body.matchAll(/<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)]
      .filter((m) => words(m[2]) >= 3)
      .map((m) => ({ index: m.index, open: m[0].match(/^<h[1-3]\b[^>]*>/i)[0], tag: m[1].toLowerCase(), text: plainText(m[2]) }));
    if (heads.length === 0) continue;
    const reaches = reachingRules(cssReaching(f, cssFiles), wrapOn);
    const unreached = heads.filter((h) => !reaches(elementOf(h.open)));
    if (unreached.length === 0) continue;
    const first = unreached[0];
    const quoted = first.text.length > 60 ? `${first.text.slice(0, 57)}…` : first.text;
    add('WARN', 'text-wrap', rel(f.abs),
      `<${first.tag}> "${quoted}"${unreached.length > 1 ? ` and ${unreached.length - 1} more heading(s)` : ''} of 3+ words reached by no text-wrap: balance|pretty rule — a wrapped heading can strand one word on its last line`,
      lineOf(f.content, first.index), 'h1, h2, h3 { text-wrap: balance }');
  }
}

// ---------------------------------------------------------------- radius-arithmetic
//
// Checks: border-radius, its four physical corner longhands and its four logical ones
// (border-start-start-radius …), outside token scopes, in .css files, <style> blocks and style
// attributes. Allowed values are the lock's tokens.radii, plus r − s for every lock radius r and
// every spacing step s where r − s > 0 (the concentric rule in
// references/taste-and-composition.md: inner = outer − padding; every radius is treated as a
// possible container), plus 0 and the pill values 9999px, 999px, 50%, 100vmax. Every px literal
// outside that set is a finding; multi-value shorthands (`8px 8px 0 0`, `8px / 4px`) check each
// value; var() is not a finding. The suggestion is the nearest allowed value and how it is derived.
//
// Cannot see: whether a derived value actually sits inside the container it was derived from
// (any r − s is accepted anywhere), a px value parked in a local custom property and read through
// var() (a custom property's role is not knowable, so it is not judged as a radius), JSX style
// objects, Tailwind rounded-[…] utilities, and values in other units or calc() with a literal,
// which are counted into one SKIP per file ("unchecked, not clean") rather than passed silently.
//
// Level: WARN, the same class as tokens-only-spacing: an off-system radius is drift a reviewer
// should see, and the arithmetic cannot tell an intended one-off from an accident. No
// tokens.radii means no allowed set to compare against: one SKIP per run, nothing enforced.
function checkRadiusArithmetic(lock, files, rel) {
  const radii = lock.tokens?.radii;
  const entries = radii && typeof radii === 'object' && !Array.isArray(radii)
    ? Object.entries(radii).filter(([, v]) => typeof v === 'number' && Number.isFinite(v) && v >= 0) : [];
  if (entries.length === 0) {
    add('SKIP', 'radius-arithmetic', '(lock)',
      'lock declares no tokens.radii — radius-arithmetic cannot name an allowed radius, so border radii are not checked until radii tokens are declared');
    return;
  }
  const spacing = Array.isArray(lock.tokens?.spacing)
    ? lock.tokens.spacing.filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0) : [];
  const allowed = new Map(); // px → how it is derived; a token wins over a derivation of the same value
  for (const [name, r] of entries) if (!allowed.has(r)) allowed.set(r, `lock radii.${name} = ${r} (var(--radius-${name}))`);
  for (const [name, r] of entries) {
    for (const s of spacing) {
      const d = r - s;
      if (d > 0 && !allowed.has(d)) allowed.set(d, `${r} − ${s} = ${d}: radii.${name} minus spacing step ${s} (concentric)`);
    }
  }
  const allowedList = [...allowed.keys()].sort((a, b) => a - b);
  const nearest = (n) => {
    let best = Infinity;
    let vals = [];
    for (const v of allowedList) {
      const d = Math.abs(v - n);
      if (d < best) { best = d; vals = [v]; } else if (d === best) vals.push(v);
    }
    return vals.map((v) => `${v}px — ${allowed.get(v)}`).join('; or ');
  };
  const PILLS = new Set(['9999px', '999px', '50%', '100vmax']);
  const KEYWORDS = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer']);
  const DECL_RE = /(?<![\w-])(border-radius|border-(?:top|bottom)-(?:left|right)-radius|border-(?:start|end)-(?:start|end)-radius)\s*:\s*([^;{}]+)/gi;
  for (const f of files) {
    const seen = new Set();
    let unreadable = 0;
    for (const { css, offset } of declarationTexts(f)) {
      let m;
      DECL_RE.lastIndex = 0;
      while ((m = DECL_RE.exec(css))) {
        const value = blankVars(m[2].replace(/!important/i, '')).trim();
        if (/[\w-]+\(/.test(value)) { if (/\d/.test(value)) unreadable += 1; continue; } // calc()/min()/…
        for (const tok of value.split(/[\s/]+/).filter(Boolean)) {
          const v = tok.toLowerCase();
          if (KEYWORDS.has(v) || PILLS.has(v) || /^0(?:\.0+)?(?:px|%|r?em)?$/.test(v)) continue;
          const px = v.match(/^(\d*\.?\d+)px$/);
          if (!px) { unreadable += 1; continue; }
          const n = parseFloat(px[1]);
          if (allowed.has(n) || seen.has(n)) continue;
          seen.add(n);
          add('WARN', 'radius-arithmetic', rel(f.abs),
            `radius ${n}px (${m[1]}: ${m[2].trim()}) is neither a lock radius nor a lock radius minus a spacing step`,
            lineOf(f.content, offset + m.index), `nearest allowed: ${nearest(n)}; allowed [${allowedList.join(', ')}] plus 0 and pills`);
        }
      }
    }
    if (unreadable > 0) {
      add('SKIP', 'radius-arithmetic', rel(f.abs),
        `${unreadable} border-radius value(s) in units or functions the static check cannot read (rem/em/%/calc() with a literal) — unchecked, not clean`);
    }
  }
}

// ---------------------------------------------------------------- scheme-mixing
//
// Checks, per lock screen that declares a colorScheme and whose url resolves to a scanned local
// file (content-lock's resolution: file:// as given, http(s) never local, anything else relative
// to the lock's directory with --src as the fallback, the url taken as written):
//   (a) every data-theme ATTRIBUTE on a tag that names light or dark, every
//       <meta name="color-scheme"> content, and every `color-scheme:` declaration outside token
//       scopes (in the screen's <style> blocks, its style attributes, and the scanned stylesheets
//       it links with rel="stylesheet", not "alternate" and never "preload") must agree with the
//       screen's scheme: a color-scheme value that names schemes must include the screen's own;
//   (b) one file carries at most one distinct data-theme attribute value;
//   (c) when the lock declares both colour modes, no raw hex outside token scopes, in the screen
//       or a stylesheet it links, may equal a token of the OTHER mode that is not also a token of
//       the screen's own mode.
// Attributes are read tag by tag (openTagsOf, which skips whole `{…}` expressions in JSX, so an
// `onClick={() => …}` or `style={{ … }}` before data-theme does not end the tag) with attributesOf,
// so prose, an escaped code sample
// (&lt;section data-theme="dark"&gt;) or a data-theme="…" written inside another attribute's
// value is never an attribute. A finding in a linked stylesheet is reported at that stylesheet's
// own file and line. A linked stylesheet that is not among the scanned files (remote, outside
// --src, or a data: URL this check does not decode) gets a SKIP naming it (at most 80 characters
// of the URL): its declarations and hex values are unchecked, not clean.
// `@media (prefers-color-scheme: …)` blocks are blanked for (a) and (c): a scheme-conditional
// block is how one source serves both schemes, not mixing. Screens without colorScheme, with a
// remote url, or whose file is not among the scanned files are skipped silently.
//
// Cannot see: a theme switched from script (a <script> body is blanked), colours reached through
// var() (the token layer decides those), rgb()/rgba()/hsl() literals, other-mode values when the
// lock carries only one mode, a tag whose attributes are not separated by whitespace, and
// data-theme values that name neither scheme (they count for (b) only).
//
// Level: ERROR. A screen that renders half in the other scheme fails its pixel reference and
// its contrast pairs, and the lock already says which scheme it is. (c) always co-fires with
// raw-hex, which reports every raw hex; this section adds which palette the value came from.
function checkSchemeMixing(lock, lockDir, srcDir, files, cssFiles, rel) {
  const colors = lock.tokens?.colors;
  const modes = ['light', 'dark'].filter((m) => colors?.[m] && typeof colors[m] === 'object' && Object.keys(colors[m]).length > 0);
  const lockColors = collectLockColorHexes(lock);
  const byFile = new Map(files.map((f) => [f.abs, f]));
  const done = new Set();
  const namesScheme = (v) => String(v).toLowerCase().match(/(?:^|[^a-z])(light|dark)(?![a-z])/)?.[1] ?? null;
  const conflicts = (value, scheme) => {
    const named = String(value).toLowerCase().match(/\b(?:light|dark)\b/g) ?? [];
    return named.length > 0 && !named.includes(scheme);
  };
  const blankSchemeMedia = (s) => s.replace(/@media[^{]*prefers-color-scheme[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, spaceFill);
  for (const s of Array.isArray(lock.screens) ? lock.screens : []) {
    const scheme = s?.colorScheme;
    if (scheme !== 'light' && scheme !== 'dark') continue;
    const u = String(s.url || '');
    let p = null;
    if (/^file:\/\//i.test(u)) { try { p = fileURLToPath(u); } catch { p = null; } }
    else if (u && !/^https?:\/\//i.test(u)) {
      const urlPath = screenPathPart(u);
      p = resolve(lockDir, urlPath);
      if (!isFile(p)) { const alt = resolve(srcDir, urlPath); p = isFile(alt) ? alt : p; }
    }
    const f = p ? byFile.get(p) : null;
    if (!f || done.has(`${f.abs}|${scheme}`)) continue;
    done.add(`${f.abs}|${scheme}`);
    const other = scheme === 'light' ? 'dark' : 'light';
    const who = `screen "${s.id}" is ${scheme} in the lock`;
    const FIX = `remove the override, or register this view as its own lock screen with colorScheme "${other}"`;

    // (a) + (b): data-theme attributes, tag by tag (html body incl. <html>, or JSX source).
    const markup = f.ext === '.html' ? blankNonContent(f.content) : JSY_EXTS.has(f.ext) ? stripJsComments(f.content) : '';
    const themes = new Map(); // lower-case value → { value, index, tag }
    for (const t of openTagsOf(markup, JSY_EXTS.has(f.ext))) {
      const a = attributesOf(t.tag).get('data-theme');
      if (!a || a.offset < 0) continue;
      const value = a.value.trim().replace(/^["'`]|["'`]$/g, '').trim();
      const tag = t.tag.match(/^<([a-zA-Z][\w:.-]*)/)[1];
      const at = t.index + a.offset;
      if (!themes.has(value.toLowerCase())) themes.set(value.toLowerCase(), { value, index: at, tag });
      const named = namesScheme(value);
      if (named && named !== scheme) {
        add('ERROR', 'scheme-mixing', rel(f.abs),
          `<${tag} data-theme="${value}"> switches part of the screen to ${named}, but ${who} — one screen, one scheme`,
          lineOf(f.content, at), FIX);
      }
    }
    if (themes.size > 1) {
      const list = [...themes.values()];
      add('ERROR', 'scheme-mixing', rel(f.abs),
        `${themes.size} distinct data-theme values in one screen (${list.map((t) => `<${t.tag} data-theme="${t.value}">`).join(', ')}) — mixing themes within one screen (${who})`,
        lineOf(f.content, list[1].index), 'keep one data-theme per screen; a second theme is a second lock screen');
    }

    // The CSS this screen carries: its own file, then each scanned stylesheet it links.
    const sheets = [f];
    if (f.ext === '.html') {
      const { sheets: linked, unread } = linkedStylesheets(f, cssFiles);
      sheets.push(...linked);
      const seenHref = new Set();
      for (const { href, index, data } of unread) {
        if (seenHref.has(href)) continue;
        seenHref.add(href);
        const shown = href.length > 80 ? `${href.slice(0, 80)}…` : href; // a data: URL can be kilobytes of base64
        add('SKIP', 'scheme-mixing', rel(f.abs),
          `linked stylesheet "${shown}" ${data ? 'is a data URL, which this check does not decode' : 'is not among the scanned files (remote, or outside --src)'} — its color-scheme declarations and hex values are unchecked for screen "${s.id}" (${scheme}), not clean`,
          lineOf(f.content, index));
      }
      for (const t of stripHtmlComments(f.content).matchAll(/<meta\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)) {
        const attrs = attributesOf(t[0]);
        if ((attrs.get('name')?.value ?? '').trim().toLowerCase() !== 'color-scheme') continue;
        const content = attrs.get('content')?.value ?? '';
        if (conflicts(content, scheme)) {
          add('ERROR', 'scheme-mixing', rel(f.abs),
            `<meta name="color-scheme" content="${content}"> does not include ${scheme}, but ${who}`,
            lineOf(f.content, t.index), FIX);
        }
      }
    }
    const own = new Set(lockColors.filter((c) => c.mode === scheme).map((c) => c.hex));
    const foreign = new Map();
    if (modes.length >= 2) for (const c of lockColors) if (c.mode === other && !own.has(c.hex) && !foreign.has(c.hex)) foreign.set(c.hex, c.name);
    const ownColors = lockColors.filter((c) => c.mode === scheme);
    for (const sheet of sheets) {
      if (sheet !== f && done.has(`${sheet.abs}|${scheme}|sheet`)) continue;
      done.add(`${sheet.abs}|${scheme}|sheet`);
      const via = sheet === f ? '' : ` (linked by ${rel(f.abs)})`;
      for (const { css, offset } of declarationTexts(sheet)) {
        const text = blankSchemeMedia(css);
        const declRe = /(?<![\w-])color-scheme\s*:\s*([^;{}]+)/gi;
        let m;
        while ((m = declRe.exec(text))) {
          if (!conflicts(m[1], scheme)) continue;
          add('ERROR', 'scheme-mixing', rel(sheet.abs),
            `"color-scheme: ${m[1].trim()}" outside a token scope does not include ${scheme}, but ${who}${via}`,
            lineOf(sheet.content, offset + m.index), FIX);
        }
      }

      // (c): a raw value from the other mode's palette.
      if (foreign.size === 0) continue;
      let buf;
      if (sheet.ext === '.css') buf = blankSchemeMedia(stripTokenScopes(stripCssComments(sheet.content)));
      else if (sheet.ext === '.html') buf = blankSchemeMedia(stripTokenScopes(stripCssComments(stripHtmlComments(sheet.content))));
      else buf = stripJsComments(sheet.content);
      const grouped = new Map();
      for (const h of scanHexHits(buf)) {
        const n = normalizeHex(h.value);
        if (!n || !foreign.has(n)) continue;
        const g = grouped.get(n) ?? { count: 0, index: h.index, raw: h.value };
        g.count += 1;
        grouped.set(n, g);
      }
      for (const [n, g] of grouped) {
        const name = foreign.get(n);
        const near = ownColors.find((c) => c.name === name) ?? nearestLockColor(n, ownColors);
        add('ERROR', 'scheme-mixing', rel(sheet.abs),
          `raw #${g.raw} (${g.count}x) is the ${other}-mode token ${name}, but ${who}${via} — a ${other} palette value inside a ${scheme} screen`,
          lineOf(buf, g.index), near ? `use var(--${near.name}), which is #${near.hex} in ${scheme}` : null);
      }
    }
  }
}

// ---------------------------------------------------------------- export-artifacts
//
// Figma export leftovers (references/spec-capture.md, "Figma export artifacts to NEVER
// reproduce"). Built in, not read from the lock: they are wrong in any system's source. Each
// pattern is a fixed literal, never a regex a lock supplies, so the scan stays linear on untrusted
// input. Banned: the export's own node attribute, and the asset hosts whose URLs expire (download
// the file beside the lock instead). NOT banned: the engine's instrumentation, data-fig-id /
// data-fig-name / data-fig-key (CONTRACT.md: elements mapped to Figma nodes carry data-fig-id; a
// skill may use a slug there by design), and links to a Figma file (figma.com/design/…), which
// do not expire. Comments are blanked first: commented-out code ships nothing.
const EXPORT_ARTIFACTS = [
  { literal: 'data-node-id', word: true, what: 'Figma export node attribute',
    fix: 'drop it; the engine\'s instrumentation is data-fig-id (CONTRACT.md)' },
  ...['figma.com/api/mcp/asset/', 'figma-alpha-api.s3', 's3-alpha-sig.figma.com'].map((literal) => ({
    literal, word: false, what: 'expiring Figma asset URL',
    fix: 'download the asset beside the lock (reference/ or assets/) and reference the local file' })),
];
const EXPORT_ARTIFACT_RES = EXPORT_ARTIFACTS.map((a) => ({ ...a,
  re: new RegExp(a.word ? `(?<![\\w-])${escapeRe(a.literal)}(?![\\w-])` : escapeRe(a.literal), 'gi') }));

function checkExportArtifacts(files, rel) {
  for (const f of files) {
    const buf = f.ext === '.css' ? stripCssComments(f.content)
      : f.ext === '.html' ? stripCssComments(stripHtmlComments(f.content))
      : stripJsComments(f.content);
    for (const a of EXPORT_ARTIFACT_RES) {
      a.re.lastIndex = 0;
      let m; let count = 0; let firstIdx = -1;
      while ((m = a.re.exec(buf))) { count += 1; if (firstIdx === -1) firstIdx = m.index; }
      if (count > 0) {
        add('ERROR', 'export-artifacts', rel(f.abs),
          `${a.what} "${a.literal}" (${count}x) — a Figma export leftover, never reproduced in source`,
          lineOf(buf, firstIdx), a.fix);
      }
    }
  }
}

// ---------------------------------------------------------------- phone-runnable
//
// A web page on a real phone gives itself away through the platform layer (viewport, touch,
// scroll, safe areas, browser chrome), and none of it shows in a desktop render or in device
// emulation, so the pixel gate cannot see it. This section reads the source for it.
//
// Scope: ONLY an .html page whose <html> tag carries `data-phone-runnable` (any value but
// "false"). The page says it is meant to be opened on a phone; nothing else is judged, and an
// undeclared page gets no finding of any level. CSS read: the page's own <style> blocks and the
// stylesheets it links (cssReaching's evidence rule). JS read: its inline <script> blocks.
//
// ERROR, wrong on any phone:
//   zoom           viewport meta with user-scalable=no/0 or maximum-scale <= 1
//   hover          a :hover rule outside `@media (hover: hover)` (the stricter
//                  `(hover: hover) and (pointer: fine)` is what the suggestion writes; the gate
//                  accepts either, since a framework's hover variant compiles to the first)
//   100vh          height / min-height / max-height of 100vh with no dvh or svh line for the same
//                  selector and property. A 100vh fallback above a dvh line, or overridden under
//                  @supports, is the supported pattern and passes. The same height set by a
//                  utility class (h-screen, min-h-screen, max-h-[100vh], behind any variant) with
//                  no dvh or svh class for the same property on the element is the same fault; a
//                  class the page's own CSS defines is read as that rule, once.
//   press feedback tappable controls (button, role="button", onclick, input type button/submit/
//                  reset) with no :active rule in the CSS and no pointerdown, touchstart or
//                  mousedown in the scripts: every press is answered on release, or not at all
//   touchmove      an addEventListener('touchmove', …) call that prevents default (preventDefault
//                  in the call, or passive: false)
//   root rules     user-select: none, or touch-action: none, in a rule on html, body, * or :root
//   safe area      env(safe-area-inset-*) with no viewport-fit=cover in the viewport meta
//   theme-color    theme-color tags, none with a media attribute, on a page that styles both
//                  colour schemes (prefers-color-scheme in its CSS, or a color-scheme meta naming
//                  light and dark)
//   user agent     navigator.userAgent read in an inline script
// WARN, a baseline line that is missing (one finding per line, the line to add as the suggestion):
//   the viewport meta's width=device-width, viewport-fit=cover and interactive-widget=
//   resizes-content; a theme-color meta; -webkit-tap-highlight-color; text-size-adjust;
//   overscroll-behavior on the root; touch-action: manipulation; user-select: none on a control;
//   and a text field (input that takes text, textarea, select) whose every reaching font-size is
//   a px literal under 16, or that no font-size rule reaches (the browser default is 13.33px).
//
// Cannot see: whether an element with touch-action: none is small enough to scroll past, whether
// a 100dvh block is an app shell or a hero (a hero wants svh), scripts loaded by src, a theme
// switched by class, elements a script builds, and anything only hardware shows. A size read
// through var(), inherit, rem or em is not judged, and a 100vh written as an arbitrary-property
// class ([height:100vh]) is not read. So a clean run means "no known tell in the source", never
// "feels native": that is still confirmed on a phone.
const PHONE_ROOT_SELECTOR = /^(?:html|body|\*|:root)$/i;
const PHONE_HOVER_MEDIA = /@media[^{]*\(\s*(?:any-)?hover\s*:\s*hover\s*\)[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi;
const PHONE_HEIGHT_PROPS = new Set(['height', 'min-height', 'max-height']);
const PHONE_NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'range', 'hidden', 'button', 'submit', 'reset', 'file', 'color', 'image']);
const PHONE_VIEWPORT_TAG = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">';

function checkPhoneRunnable(htmlFiles, cssFiles, rel) {
  for (const f of htmlFiles) {
    if (!/data-phone-runnable/i.test(f.content)) continue;
    const html = stripHtmlComments(f.content);
    const tagsOnly = html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, spaceFill); // a tag inside JS/CSS text is not markup
    const tags = openTagsOf(tagsOnly, false).map((t) => ({ index: t.index, tag: t.tag, el: elementOf(t.tag), attrs: attributesOf(t.tag) }));
    const attr = (t, name) => (t.attrs.get(name)?.value ?? '').trim().toLowerCase();
    const declared = tags.find((t) => t.el.tag === 'html');
    if (!declared || !declared.attrs.has('data-phone-runnable') || attr(declared, 'data-phone-runnable') === 'false') continue;

    const file = rel(f.abs);
    const err = (detail, line, fix) => add('ERROR', 'phone-runnable', file, detail, line, fix);
    const warn = (detail, line, fix) => add('WARN', 'phone-runnable', file, detail, line, fix);
    const lineHtml = (idx) => lineOf(f.content, idx);
    const sheets = [
      ...styleBlocks(html).map((b) => ({ css: stripCssComments(b.css), offset: b.offset })),
      ...linkedStylesheets(f, cssFiles).sheets.map((c) => ({ css: stripCssComments(c.content), offset: null })),
    ];
    // A linked stylesheet has no line in this page: the finding is still filed on the page.
    const lineCss = (sheet, idx) => (sheet.offset === null ? undefined : lineHtml(sheet.offset + idx));
    const rulesOf = (sheet, css = sheet.css) => cssRules(css).map((r) => ({ ...r, sheet, decls: declsOf(r.body), selector: r.selector.replace(/\s+/g, ' ') }));
    const rules = sheets.flatMap((s) => rulesOf(s));
    const lineRule = (r) => lineCss(r.sheet, r.index);
    const scripts = scriptBlocks(html).map((b) => ({ js: stripJsComments(b.js), offset: b.offset }));
    const metas = (name) => tags.filter((t) => t.el.tag === 'meta' && attr(t, 'name') === name);
    const viewportTag = metas('viewport')[0];
    const viewport = new Map((viewportTag ? attr(viewportTag, 'content') : '').split(/[,;]/)
      .map((part) => part.split('=').map((x) => x.trim())).filter(([k]) => k).map(([k, v = '']) => [k, v]));
    const onRoot = (r) => selectorList(r.selector).some((s) => PHONE_ROOT_SELECTOR.test(s));
    const declares = (r, props, value) => r.decls.some((d) => props.includes(d.prop) && value.test(d.value));
    const SELECT = ['user-select', '-webkit-user-select'];

    // ---- ERROR: wrong on any phone
    if (['no', '0'].includes(viewport.get('user-scalable'))) {
      err('viewport meta sets user-scalable=no — pinch zoom is switched off, an accessibility failure',
        lineHtml(viewportTag.index), 'remove it; if the page zoomed into a text field, give the field a 16px font size');
    }
    const maxScale = parseFloat(viewport.get('maximum-scale'));
    if (maxScale <= 1) {
      err(`viewport meta sets maximum-scale=${maxScale} — pinch zoom is switched off, an accessibility failure`,
        lineHtml(viewportTag.index), 'remove it; if the page zoomed into a text field, give the field a 16px font size');
    }

    const ungated = sheets.flatMap((s) => rulesOf(s, s.css.replace(PHONE_HOVER_MEDIA, spaceFill)))
      .filter((r) => /:hover(?![\w-])/i.test(r.selector));
    if (ungated.length) {
      err(`${ungated.length} :hover rule(s) outside @media (hover: hover) (first: "${ungated[0].selector}") — a touch browser applies :hover on tap and keeps it until the next tap elsewhere`,
        lineRule(ungated[0]), 'move every :hover rule inside @media (hover: hover) and (pointer: fine); press feedback belongs on :active');
    }

    const dynamicHeights = new Set(rules.flatMap((r) => r.decls
      .filter((d) => PHONE_HEIGHT_PROPS.has(d.prop) && /\d[ds]vh\b/i.test(d.value)).map((d) => `${r.selector}|${d.prop}`)));
    const fullVh = rules.flatMap((r) => r.decls
      .filter((d) => PHONE_HEIGHT_PROPS.has(d.prop) && /(?<![\w.])100vh\b/i.test(d.value) && !dynamicHeights.has(`${r.selector}|${d.prop}`))
      .map((d) => ({ r, d })));
    if (fullVh.length) {
      const { r, d } = fullVh[0];
      err(`${fullVh.length} height(s) of 100vh with no dvh or svh line for the same selector (first: "${r.selector} { ${d.prop}: ${d.value} }") — 100vh is the viewport with the browser bars hidden, so on load the block overflows by the height of the URL bar`,
        lineRule(r), `keep the 100vh line as a fallback and add ${d.prop}: 100dvh under it (100svh for a hero or first screen)`);
    }
    // The same height set by a utility class (h-screen, min-h-[100vh], behind any variant): a
    // framework that builds its CSS at run time leaves no rule in the page for the check above.
    // A class the page's own CSS defines is a rule, and was judged there.
    const heightClasses = (t) => [...t.el.classes].flatMap((name) => {
      const m = /^(h|min-h|max-h)-(screen|[ds]vh|\[.*\])$/.exec(spaceArbitraryValues(name).replace(/^(?:(?:[^:[\]]|\[[^\]]*\])*:)*/, '').replace(/^!|!$/g, ''));
      return m ? [{ name, prop: m[1], dynamic: /^[ds]vh$|\d[ds]vh\b/i.test(m[2]), full: m[2] === 'screen' || /(?<![\w.])100vh\b/i.test(m[2]) }] : [];
    });
    // Asked once per class name (the name holds its property), whatever the number of elements
    // that carry it. A rule that names the class and sets another property leaves the
    // framework's height in place.
    const owned = new Map();
    const ownClass = ({ name, prop }) => {
      if (!owned.has(name)) {
        const selector = new RegExp(`\\.${escapeRe(name)}(?![\\w-])`);
        const height = prop.replace(/h$/, 'height');
        owned.set(name, rules.some((r) => r.decls.some((d) => d.prop === height) && selector.test(r.selector.replace(/\\/g, ''))));
      }
      return owned.get(name);
    };
    const fullVhClasses = tags.flatMap((t) => {
      const sized = heightClasses(t);
      return sized.filter((c) => c.full && !sized.some((o) => o.dynamic && o.prop === c.prop) && !ownClass(c)).map((c) => ({ t, c }));
    });
    if (fullVhClasses.length) {
      const { t, c } = fullVhClasses[0];
      const inUnit = (unit) => c.name.replace(/screen(?=!?$)/, '[100vh]').replace(/100vh/gi, `100${unit}`);
      err(`${fullVhClasses.length} class(es) that set a height of 100vh with no dvh or svh class for the same property on the same element (first: "${c.name}" on <${t.el.tag}>) — 100vh is the viewport with the browser bars hidden, so on load the block overflows by the height of the URL bar`,
        lineHtml(t.index), `replace it with ${inUnit('dvh')} (${inUnit('svh')} for a hero or first screen)`);
    }

    const tappable = tags.filter((t) => t.el.tag === 'button' || attr(t, 'role') === 'button' || t.attrs.has('onclick')
      || (t.el.tag === 'input' && ['button', 'submit', 'reset'].includes(attr(t, 'type'))));
    if (tappable.length && !rules.some((r) => /:active(?![\w-])/i.test(r.selector))
      && !scripts.some((s) => /\b(?:pointerdown|touchstart|mousedown)\b/.test(s.js))) {
      err(`${tappable.length} tappable control(s) and no :active rule or pointerdown listener — a control that only reacts on click answers when the finger leaves, which reads as lag`,
        lineHtml(tappable[0].index), 'give every tappable control an :active state (100 to 160ms, ease-out), or listen to pointerdown');
    }

    let blocking = 0;
    let blockingLine;
    for (const s of scripts) {
      const re = /addEventListener\s*\(\s*(['"`])touchmove\1/g;
      let m;
      while ((m = re.exec(s.js))) {
        let depth = 1;
        let j = re.lastIndex;
        for (; j < s.js.length && depth > 0; j++) {
          if (s.js[j] === '(') depth += 1;
          else if (s.js[j] === ')') depth -= 1;
        }
        const call = s.js.slice(re.lastIndex, j);
        if (/\bpreventDefault\s*\(/.test(call) || /\bpassive\s*:\s*false\b/.test(call)) {
          blocking += 1;
          blockingLine ??= lineHtml(s.offset + m.index);
        }
      }
    }
    if (blocking) {
      err(`${blocking} touchmove listener(s) that prevent default — a non-passive listener holds every scroll frame until the script answers`,
        blockingLine, 'against overscroll use overscroll-behavior (none on the root, contain on an inner scroller); for a gesture the element owns, declare touch-action (pan-y, pan-x or none) and use pointer events');
    }

    const selectRoot = rules.find((r) => onRoot(r) && declares(r, SELECT, /^none\b/i));
    if (selectRoot) {
      err(`user-select: none on the document root ("${selectRoot.selector}") — nobody can copy an address, an error message or an order number`,
        lineRule(selectRoot), 'put it on controls only: button, [role="button"], tabs, chips, drag handles');
    }
    const touchRoot = rules.find((r) => onRoot(r) && declares(r, ['touch-action'], /^none\b/i));
    if (touchRoot) {
      err(`touch-action: none on the document root ("${touchRoot.selector}") — the page cannot be scrolled by touch`,
        lineRule(touchRoot), 'put it only on an element whose gesture owns both axes; pan-y or pan-x leaves the other axis to the browser');
    }

    const cover = viewport.get('viewport-fit') === 'cover';
    const safeArea = rules.find((r) => /env\(\s*safe-area-inset-/i.test(r.body));
    if (safeArea && !cover) {
      err('env(safe-area-inset-*) is read but the viewport meta has no viewport-fit=cover — every inset resolves to 0',
        lineRule(safeArea), 'add viewport-fit=cover to the viewport meta, then pad the fixed header and bottom bar with the insets');
    }

    const themes = metas('theme-color');
    const bothSchemes = sheets.some((s) => /prefers-color-scheme/i.test(s.css))
      || metas('color-scheme').some((t) => /\blight\b/.test(attr(t, 'content')) && /\bdark\b/.test(attr(t, 'content')));
    if (themes.length && bothSchemes && !themes.some((t) => t.attrs.has('media'))) {
      err('one theme-color for a page that styles both colour schemes — the status bar is wrong in one of them',
        lineHtml(themes[0].index), 'one <meta name="theme-color"> per scheme, each with media="(prefers-color-scheme: …)" and the colour at the top of the page in that scheme');
    }

    for (const s of scripts) {
      const m = /\bnavigator\s*\.\s*userAgent\b/.exec(s.js);
      if (!m) continue;
      err('navigator.userAgent is read — a user-agent string does not say what the device can do (a tablet with a trackpad, a laptop with a touchscreen)',
        lineHtml(s.offset + m.index), 'ask the platform: @media (hover: hover), (pointer: fine | coarse), or matchMedia with the same queries');
      break;
    }

    // ---- WARN: a baseline line that is missing
    const missing = [
      viewport.get('width') !== 'device-width' && 'width=device-width',
      !cover && !safeArea && 'viewport-fit=cover', // with env() in use its absence is the ERROR above
      viewport.get('interactive-widget') !== 'resizes-content' && 'interactive-widget=resizes-content',
    ].filter(Boolean);
    if (missing.length) {
      warn(viewportTag
        ? `viewport meta lacks ${missing.join(', ')} — the baseline for a page that paints edge to edge and resizes for the software keyboard`
        : 'no viewport meta — the phone lays the page out at desktop width and scales it down',
      viewportTag ? lineHtml(viewportTag.index) : undefined, PHONE_VIEWPORT_TAG);
    }
    if (!themes.length) {
      warn('no theme-color meta — the status bar and the browser chrome keep their default colour',
        undefined, '<meta name="theme-color" content="…"> with the colour at the very top of the page; one per prefers-color-scheme when the page has two schemes');
    }
    const anywhere = (props, value = /./) => rules.some((r) => declares(r, props, value));
    if (!anywhere(['-webkit-tap-highlight-color'])) {
      warn('no -webkit-tap-highlight-color — the browser paints its grey or blue flash over every tapped control',
        undefined, 'html { -webkit-tap-highlight-color: transparent; }, and an :active state on every tappable control');
    }
    if (!anywhere(['-webkit-text-size-adjust', 'text-size-adjust'])) {
      warn('no text-size-adjust — the phone inflates font sizes when it turns to landscape',
        undefined, 'html { -webkit-text-size-adjust: 100%; }');
    }
    if (!rules.some((r) => onRoot(r) && declares(r, ['overscroll-behavior', 'overscroll-behavior-y'], /./))) {
      warn('no overscroll-behavior on the document root — scrolling past the top pulls to refresh or rubber-bands the whole page',
        undefined, 'html, body { overscroll-behavior: none; }, and contain on inner scrollers; leave it out on purpose when the page is a document where pull-to-refresh is welcome');
    }
    if (!anywhere(['touch-action'], /\bmanipulation\b/i)) {
      warn('no touch-action: manipulation — a tap can wait for a possible double-tap zoom before it fires',
        undefined, 'button, a, [role="button"] { touch-action: manipulation; }');
    }
    if (!rules.some((r) => !onRoot(r) && declares(r, SELECT, /^none\b/i))) {
      warn('no user-select: none on any control — a long press selects a button\'s label',
        undefined, 'button, [role="button"] { user-select: none; -webkit-user-select: none; } (controls only, never body text)');
    }

    const fields = tags.filter((t) => t.el.tag === 'textarea' || t.el.tag === 'select'
      || (t.el.tag === 'input' && !PHONE_NON_TEXT_INPUTS.has(attr(t, 'type') || 'text')));
    // undefined = not a px literal (var(), inherit, rem, em): not judged.
    const pxOf = (d) => {
      const m = d.prop === 'font-size' ? d.value.match(/^(\d*\.?\d+)px\b/i) : d.value.match(/(?<![\w.])(\d*\.?\d+)px\b/i);
      return m ? Number(m[1]) : undefined;
    };
    const isSize = (d) => d.prop === 'font-size' || d.prop === 'font';
    const sizeRules = rules.flatMap((r) => r.decls.filter(isSize)
      .map((d) => ({ subjects: selectorList(r.selector).map(subjectCompound), px: pxOf(d) })));
    const sizesOf = (t) => [
      ...sizeRules.filter((s) => s.subjects.some((c) => compoundMatches(c, t.el))).map((s) => s.px),
      ...(t.el.style === null ? [] : declsOf(t.el.style).filter(isSize).map(pxOf)),
    ];
    const small = fields.map((t) => ({ t, sizes: sizesOf(t) })).filter(({ sizes }) => sizes.every((px) => px < 16));
    if (small.length) {
      const { t, sizes } = small[0];
      warn(`${small.length} text field(s) under 16px (first: <${t.el.tag}>, ${sizes.length ? `font-size ${Math.max(...sizes)}px` : 'no font-size rule reaches it, so it takes the browser default of 13.33px'}) — iOS zooms the page when the field takes focus and does not zoom back`,
        lineHtml(t.index), 'input, textarea, select { font-size: 16px; } (inside @media (pointer: coarse) when the desktop wants them smaller)');
    }
  }
}

// ================================================================ MICROCOPY GATE (plan §5.7 mechanical subset)

function checkBannedJargon(lock, htmlFiles, rel) {
  const jargon = lock.content?.bannedJargon;
  if (!jargon || typeof jargon !== 'object') {
    add('SKIP', 'banned-jargon', '(lock)', 'lock has no content.bannedJargon — check skipped');
    return;
  }
  const items = []; // { locale, e, needle } in lock order, which is report order
  for (const [locale, entries] of Object.entries(jargon)) {
    if (!Array.isArray(entries)) continue;
    for (const e of entries) if (e?.term) items.push({ locale, e, needle: e.term.normalize('NFC').toLowerCase() });
  }
  // Each term is a literal substring grep (an inflected "beneficiarul" is still "beneficiar"). One
  // exception: a hit lying wholly inside a longer banned term's hit is that term's word, not a
  // second one ("beneficiar" inside "beneficiary" read one English word as RO jargon too, two
  // errors for one word). Hits are non-overlapping per term, as split() counted them; sorted by
  // start then longest first, a hit is inside an earlier one exactly when the furthest end seen so
  // far reaches its own end. A tie (the same span twice) keeps the term listed first.
  const kept = htmlFiles.map((f) => {
    const hay = f.vis.toLowerCase();
    const spans = [];
    items.forEach(({ needle }, k) => {
      let ord = 0;
      for (let p = hay.indexOf(needle); p !== -1; p = hay.indexOf(needle, p + needle.length)) {
        spans.push({ k, start: p, end: p + needle.length, ord: ord++ });
      }
    });
    spans.sort((x, y) => x.start - y.start || y.end - x.end || x.k - y.k);
    const ords = items.map(() => []); // per term: ordinals of its counted hits
    let reach = -1;
    for (const sp of spans) {
      if (sp.end <= reach) continue;
      reach = sp.end;
      ords[sp.k].push(sp.ord);
    }
    for (const o of ords) o.sort((x, y) => x - y);
    return ords;
  });
  items.forEach(({ locale, e, needle }, k) => {
    htmlFiles.forEach((f, fi) => {
      const ords = kept[fi][k];
      const count = ords.length;
      if (count === 0) return;
      // Line of the first COUNTED visible occurrence. The first raw occurrence can sit in a
      // comment, the <head> or an attribute. Searched in the line-aligned visible text, folded the
      // way hay is (NFC, lower case); f.vis collapsed every whitespace run to one space, so each
      // run in the needle matches \s+ here, line breaks included: a term wrapped across two
      // source lines is still found, and the line reported is where it starts. Occurrences keep
      // their order between the two forms, so the n-th match here is hay's n-th hit.
      const text = visibleLines(f.content).map((l) => l.normalize('NFC').toLowerCase()).join('\n');
      const re = new RegExp(needle.split(/\s+/).map(escapeRe).join('\\s+'), 'g');
      let m = null;
      for (let n = 0; n <= ords[0]; n++) if (!(m = re.exec(text))) break;
      // No replacement in the lock → no suggestion; never print `use: "undefined"`.
      const hasReplacement = typeof e.replacement === 'string' && e.replacement.trim() !== '';
      add('ERROR', 'banned-jargon', rel(f.abs),
        `banned jargon (${locale}) "${e.term}" found ${count}x`,
        m ? lineOf(text, m.index) : undefined, hasReplacement ? `use: "${e.replacement}"` : null);
    });
  });
}

function checkDisclosures(lock, lockDir, htmlFiles, rel) {
  const inventory = lock.content?.disclosureInventory;
  if (!Array.isArray(inventory) || inventory.length === 0) {
    add('SKIP', 'disclosure-presence', '(lock)', 'lock has no content.disclosureInventory — check skipped');
    return;
  }
  const screens = Array.isArray(lock.screens) ? lock.screens : [];
  for (const entry of inventory) {
    const screen = screens.find((s) => s?.id === entry?.flow);
    if (!screen) continue; // flow names that are not screen ids are out of static scope
    // Resolve the screen's HTML: local path relative to the lock (CONTRACT path rule).
    let vis = null;
    let where = null;
    const u = String(screen.url || '');
    let p = null;
    if (/^file:\/\//i.test(u)) { try { p = fileURLToPath(u); } catch { p = null; } }
    else if (!/^https?:\/\//i.test(u)) p = resolve(lockDir, screenPathPart(u));
    if (p && isFile(p)) {
      vis = visibleHtmlText(readFileSync(p, 'utf8'));
      where = p;
    } else if (htmlFiles.length > 0) { // remote/unresolvable url: search every scanned page
      vis = htmlFiles.map((f) => f.vis).join('\n');
      where = null;
    }
    if (vis === null) {
      add('WARN', 'disclosure-presence', `screen "${screen.id}"`,
        `cannot resolve the screen's HTML (url "${u}") and no .html files scanned — disclosure presence UNVERIFIED`);
      continue;
    }
    for (const must of entry.mustContain || []) {
      const needle = String(must).normalize('NFC');
      if (!vis.includes(needle)) {
        const shown = needle.length > 70 ? needle.slice(0, 70) + '…' : needle;
        add('ERROR', 'disclosure-presence', where ? rel(where) : '(all scanned html)',
          `⚠ Legal: mandatory disclosure missing: "${shown}" (flow "${entry.flow}" → screen "${screen.id}")`);
      }
    }
  }
}

function checkRoDiacritics(lock, htmlFiles, rel) {
  const locales = lock.content?.locales;
  if (!Array.isArray(locales) || !locales.includes('ro')) return; // nothing to check
  // content.diacritics === false → the target system CANNOT accept RO special characters
  // (e.g. a backend constraint); the check inverts: diacritics become the defect.
  if (lock.content?.diacritics === false) {
    for (const f of htmlFiles) {
      const m = f.vis.match(/[ăâîșțĂÂÎȘȚşţŞŢ]/g);
      if (m) add('ERROR', 'ro-diacritics', rel(f.abs),
        `${m.length}x Romanian special characters found but content.diacritics=false (target backend rejects them) — write plain-ASCII Romanian (a/i/s/t)`);
    }
    return;
  }
  for (const f of htmlFiles) {
    const counts = new Map();
    let m;
    const re = /(?<![\p{L}])(si|sa|stii|tara)(?![\p{L}])/giu;
    while ((m = re.exec(f.vis))) {
      const w = m[1].toLowerCase();
      counts.set(w, (counts.get(w) || 0) + 1);
    }
    for (const [w, n] of counts) {
      add('WARN', 'ro-diacritics', rel(f.abs),
        `possible missing RO diacritics: bare "${w}" (${n}x) — RO copy must use full comma-below diacritics (ș/ț)`);
    }
  }
}

function checkButtonLength(htmlFiles, rel) {
  for (const f of htmlFiles) {
    const seen = new Set();
    const collect = [];
    let m;
    const btnRe = /<button\b[^>]*>([\s\S]*?)<\/button>/gi;
    while ((m = btnRe.exec(f.content))) collect.push({ idx: m.index, inner: m[1] });
    const ctaRe = /<([a-zA-Z][\w-]*)\b[^>]*data-slot\s*=\s*["']cta["'][^>]*>([\s\S]*?)<\/\1>/gi;
    while ((m = ctaRe.exec(f.content))) collect.push({ idx: m.index, inner: m[2] });
    for (const { idx, inner } of collect) {
      if (seen.has(idx)) continue;
      seen.add(idx);
      const text = decodeEntities(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().normalize('NFC');
      if (!text) continue; // icon-only control — not a length problem
      const words = text.split(/\s+/).length;
      if (words > 3 || text.length > 25) {
        add('ERROR', 'button-length', rel(f.abs),
          `button/cta text "${text}" is ${words} words / ${text.length} chars — max 3 words and 25 chars ([Verb][object], imperative)`,
          lineOf(f.content, idx));
      }
    }
  }
}

function checkSentenceLength(htmlFiles, rel) {
  for (const f of htmlFiles) {
    let reported = 0;
    for (const seg of f.vis.split(/[.!?…]+/)) {
      const words = seg.trim().split(/\s+/).filter(Boolean);
      if (words.length > 20 && reported < 5) {
        reported += 1;
        add('WARN', 'sentence-length', rel(f.abs),
          `sentence with ${words.length} words (max 20): "${words.slice(0, 8).join(' ')}…"`);
      }
    }
  }
}

function checkColorOnlyStatus(htmlFiles, rel) {
  for (const f of htmlFiles) {
    let m;
    const re = /<([a-zA-Z][\w-]*)\b[^>]*class\s*=\s*["']([^"']*(?:error|success|warning)[^"']*)["'][^>]*>([\s\S]*?)<\/\1>/gi;
    while ((m = re.exec(f.content))) {
      if (VOID_TAGS.has(m[1].toLowerCase())) continue;
      const text = decodeEntities(m[3].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      // Text means a letter or a digit. A dot, a tick or an icon glyph alone (●, ✓, ⚠) is the
      // icon half of icon+text: shape and colour, still no words.
      if (!/[\p{L}\p{N}]/u.test(text)) {
        add('WARN', 'color-only-status', rel(f.abs),
          `<${m[1]} class="${m[2]}"> has no text content${text ? ` (only "${text.slice(0, 20)}")` : ''} — status must not be conveyed by color alone (icon+text required)`,
          lineOf(f.content, m.index));
      }
    }
  }
}

// Optional screens[].lockedStrings — copy that restyling must carry over verbatim, in the
// given relative order. Absent → silent, no finding of any level. The screen's source
// resolves like checkDisclosures (lock-relative url per the CONTRACT path rule, --src as
// fallback); an unresolvable source is a SKIP with reason, never a failure.
function checkContentLock(lock, lockDir, srcDir, rel) {
  const screens = Array.isArray(lock.screens) ? lock.screens : [];
  const short = (s) => (s.length > 60 ? s.slice(0, 60) + '…' : s);
  for (const screen of screens) {
    if (!screen || typeof screen !== 'object') continue;
    const locked = Array.isArray(screen.lockedStrings) ? screen.lockedStrings : null;
    if (!locked || locked.length === 0) continue;
    const u = String(screen.url || '');
    let p = null;
    if (/^file:\/\//i.test(u)) { try { p = fileURLToPath(u); } catch { p = null; } }
    else if (!/^https?:\/\//i.test(u)) {
      const urlPath = screenPathPart(u);
      p = resolve(lockDir, urlPath);
      if (!isFile(p)) { const alt = resolve(srcDir, urlPath); p = isFile(alt) ? alt : p; }
    }
    if (!p || !isFile(p)) {
      add('SKIP', 'content-lock', `screen "${screen.id}"`,
        `screen source (url "${u}") not found under --src — lockedStrings unverifiable for this screen`);
      continue;
    }
    const vis = visibleHtmlText(readFileSync(p, 'utf8'));
    let cursor = 0;
    let prev = null; // last locked string located (order anchor for pair reporting)
    for (const raw of locked) {
      const needle = String(raw).replace(/\s+/g, ' ').trim().normalize('NFC');
      if (!needle) continue;
      const anywhere = vis.indexOf(needle);
      if (anywhere === -1) {
        add('ERROR', 'content-lock', rel(p),
          `screen "${screen.id}": locked content missing — restyling must not rewrite meaning: "${short(needle)}"`);
        continue; // a missing string does not advance the order cursor
      }
      const inOrder = vis.indexOf(needle, cursor);
      if (inOrder === -1) {
        add('ERROR', 'content-lock', rel(p),
          `screen "${screen.id}": locked content out of order — "${short(needle)}" must follow "${short(prev ?? '')}" in the page but appears before it`);
        cursor = anywhere + needle.length; // resync on the actual position so later pairs still compare
      } else {
        cursor = inOrder + needle.length;
      }
      prev = needle;
    }
  }
}

function checkImageryProvenance(lock, files, rel, isDerivedAsset) {
  // Only enforced when the lock declares an imagery library (lock.imagery). Every inline <svg>
  // in generated screen source must declare what it is: a captured library asset
  // (data-fig-name), a chart (data-chart), or an explicitly declared derived composition
  // (data-derived-art, Tier 2/3 of imagery.policy). Undeclared artwork = invented artwork.
  if (!lock.imagery) { add('SKIP', 'imagery-provenance', '(lock)', 'lock has no imagery section'); return; }
  const screenSource = files.filter((f) =>
    (f.ext === '.html' || f.ext === '.jsx' || f.ext === '.tsx') && !isDerivedAsset(f));
  for (const f of screenSource) {
    let m;
    const re = /<svg\b[^>]*>/gi;
    while ((m = re.exec(f.content))) {
      const tag = m[0];
      if (/data-fig-name\s*=|data-chart\s*=|data-derived-art\s*=/.test(tag)) continue;
      add('ERROR', 'imagery-provenance', rel(f.abs),
        `inline <svg> with no imagery declaration — add data-fig-name (captured asset), data-chart (chart), or data-derived-art (declared Tier 2/3 composition per imagery.policy)`,
        lineOf(f.content, m.index));
    }
  }
}

function checkFigIdCoverage(lock, lockDir, lockLabel, rel) {
  // Gate integrity. A screen that declares figIds is asking the geometry gate to resolve them,
  // and render.mjs resolves them with document.querySelector(`[data-fig-id="${domId}"]`). So a
  // null domId queries [data-fig-id="null"] and a fixture without the attribute matches nothing.
  // Either way geometry reports "missing" and STOPS — the pixel diff, which is the check that
  // actually compares the design, never runs. The screen looks verified while nothing was
  // compared. That silence is the defect; this makes it loud, at the gate people actually run.
  const screens = Array.isArray(lock.screens) ? lock.screens : [];
  let declared = 0;
  for (const s of screens) {
    const figIds = Array.isArray(s.figIds) ? s.figIds : [];
    if (!figIds.length) continue;
    const srcPath = s.url ? resolve(lockDir, screenPathPart(s.url)) : null;
    const html = srcPath && isFile(srcPath) ? readFileSync(srcPath, 'utf8') : null;
    for (const f of figIds) {
      declared++;
      if (!f.domId) {
        add('ERROR', 'figid-coverage', lockLabel,
          `screen "${s.id}" declares figId "${f.figmaNodeId}" with no domId — render.mjs will query [data-fig-id="null"], geometry reports "missing", and the pixel diff never runs. Set domId (conventionally the figmaNodeId) and tag the element.`);
        continue;
      }
      // Deliberately a substring test, not `data-fig-id="<id>"`. These fixtures are
      // client-rendered: the id reaches the DOM as a JSX prop, so the literal attribute never
      // appears in source. Testing for the attribute form reports found-at-render elements as
      // missing. Whether the element truly resolves is the render dump's job (geometry.mjs);
      // all this can honestly assert is that the id is referenced by the source at all.
      if (html && !html.includes(f.domId)) {
        add('ERROR', 'figid-coverage', rel(srcPath),
          `screen "${s.id}" declares figId domId "${f.domId}" but that id appears nowhere in this file — nothing can carry data-fig-id="${f.domId}", so geometry blocks before the pixel diff and this screen is never actually compared`);
      }
    }
  }
  if (!declared) add('SKIP', 'figid-coverage', '(lock)', 'no screen declares figIds');
}

// Gate integrity. A style/class value assembled at runtime is invisible to every other static
// check in this file — raw-hex, tokens-only-spacing and type-scale all match literal text, and
// a value built from a template literal, concatenation, a join, or an attribute set through
// setAttribute/setProperty/Object.assign has no literal text to match. Flagging the construct
// itself makes that blind spot explicit instead of letting a runtime-built value read as
// silently clean. Scans .js/.jsx/.tsx/.ts AND inline <script> bodies in .html — the golden fixture
// itself ships one, and a construct that only escapes detection inside <script> would defeat
// the whole point of this section.
//
// Known remaining blind spots (named, not hidden, per this section's own rule): CSS-in-JS
// tagged templates (`styled.div\`...\``, `css\`...\``); framework binding syntax (`:class`,
// `[ngClass]`, `class:foo`); JSX inline style OBJECTS with a non-literal value
// (`style={{color: c}}` — the most common React dynamic-style form, and NOT covered by the
// `style attribute` construct above, which only matches a template-literal string, not an
// object literal); `innerHTML`; and any external `<script src="...">` — there is no local text
// for a source walk to read. (Routing a value through a helper function before it reaches
// setAttribute, and building a string via `+=` before assigning it, are both still caught here
// — the helper call and the final assignment are ordinary sink matches — so neither is listed
// as a blind spot.)
// The same rule one level up: a whole file no section reads. One SKIP row names every such type
// with its count and its first file, so a tree whose colours live in a .scss or a .vue file does
// not read as clean because nothing was said about it. The row is bounded: UNREAD_TYPES_SHOWN
// types by name, the rest as one count. A file the provenance receipt holds by hash is named like
// any other: the hash says the file has not changed, not that anything read it.
function checkUnreadSources(unread, rel) {
  if (unread.length === 0) return;
  const byType = new Map(); // type → { count, first }
  for (const abs of [...unread].sort()) {
    const ext = extname(abs).toLowerCase() || '(no extension)';
    if (!byType.has(ext)) byType.set(ext, { count: 0, first: rel(abs) });
    byType.get(ext).count += 1;
  }
  const types = [...byType];
  const shown = types.slice(0, UNREAD_TYPES_SHOWN).map(([ext, t]) => `${ext} (${t.count}, first: ${t.first})`);
  const rest = types.slice(UNREAD_TYPES_SHOWN);
  if (rest.length) shown.push(`and ${rest.length} more type(s) (${rest.reduce((n, [, t]) => n + t.count, 0)} file(s))`);
  add('SKIP', 'unreadable-values', '(src)',
    `${unread.length} file(s) under --src were not read: ${shown.join(', ')} — no section reads these file types, so they are unchecked, not clean`);
}

function checkUnreadableValues(files, rel) {
  // string concatenation (+) and array .join(...) are, unlike every other construct below,
  // context-free JS patterns with no attribute-adjacent anchor of their own — a bare regex
  // match fires on ordinary string building that has nothing to do with class/style (money
  // formatting, i18n keys, URL construction, log lines), which makes the "style value built at
  // runtime" message false. So they only count inside an actual class/style SINK: a
  // className=/class=/style= attribute or member assignment, a setAttribute("class"|"style", …)
  // argument, a style.<prop>=/style['prop']= assignment, or an Object.assign(<x>.style, …)
  // argument — the same sink list the other constructs already match against.
  const GLOBAL_CONSTRUCTS = [
    { key: 'className/class attribute or assignment', re: /\b(?:className|class)\s*=\s*\{?\s*`[^`]*\$\{[^`]*`/g },
    { key: 'style attribute', re: /\bstyle\s*=\s*\{?\s*`[^`]*\$\{[^`]*`/g },
    { key: 'style.<property> assignment', re: /\bstyle\s*\.\s*[A-Za-z][\w-]*\s*=\s*`[^`]*\$\{[^`]*`/g },
    { key: 'style[<property>] bracket assignment', re: /\bstyle\s*\[\s*['"][\w-]+['"]\s*\]\s*=\s*`[^`]*\$\{[^`]*`/g },
    { key: 'setProperty(...)', re: /\.setProperty\(\s*[^,]*,\s*`[^`]*\$\{[^`]*`/g },
    { key: 'Object.assign(<el>.style, …)', re: /\bObject\.assign\(\s*[\w.$]*\.style\s*,/g },
    { key: 'setAttribute("class"|"style", …) with a computed value', re: /\.setAttribute\(\s*(['"])(?:class|style)\1\s*,\s*(?!\1[^'"]*\1\s*\))[^)]*\)/g },
    { key: 'document.write(...) with dynamic content', re: /document\.write\(\s*[^)]*?[+`][^)]*\)/g },
  ];
  const SINK_SCOPED_CONSTRUCTS = [
    { key: 'string concatenation (+) with a non-literal operand, in a class/style sink', re: /(?:['"][^'"]*['"]\s*\+\s*[A-Za-z_$][\w.$]*|[A-Za-z_$][\w.$]*\s*\+\s*['"][^'"]*['"])/g },
    { key: 'array .join(...) in a class/style sink', re: /\[[^\]]*\]\s*\.\s*join\s*\(/g },
  ];

  for (const f of files) {
    const sources = []; // [{ text, baseOffset }]
    if (JSY_EXTS.has(f.ext)) {
      sources.push({ text: stripJsComments(f.content), baseOffset: 0 });
    } else if (f.ext === '.html') {
      for (const b of scriptBlocks(f.content)) sources.push({ text: stripJsComments(b.js), baseOffset: b.offset });
    } else {
      continue;
    }

    const report = (key, count, firstAbsIdx) => {
      if (count === 0) return;
      add('WARN', 'unreadable-values', rel(f.abs),
        `${key} (${count} site${count === 1 ? '' : 's'}, first at line ${lineOf(f.content, firstAbsIdx)}) — style value built at runtime — the static gate cannot verify it; findings here mean "unchecked", not "clean"`,
        lineOf(f.content, firstAbsIdx));
    };

    for (const { key, re } of GLOBAL_CONSTRUCTS) {
      let count = 0;
      let firstAbsIdx = -1;
      for (const { text, baseOffset } of sources) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(text))) {
          count += 1;
          if (firstAbsIdx === -1) firstAbsIdx = baseOffset + m.index;
          if (m[0] === '') re.lastIndex += 1; // never spin on a zero-width match
        }
      }
      report(key, count, firstAbsIdx);
    }

    for (const { key, re } of SINK_SCOPED_CONSTRUCTS) {
      let count = 0;
      let firstAbsIdx = -1;
      for (const { text, baseOffset } of sources) {
        for (const span of findClassStyleSinks(text)) {
          re.lastIndex = 0;
          let m;
          while ((m = re.exec(span.text))) {
            count += 1;
            const abs = baseOffset + span.start + m.index;
            if (firstAbsIdx === -1) firstAbsIdx = abs;
            if (m[0] === '') re.lastIndex += 1;
          }
        }
      }
      report(key, count, firstAbsIdx);
    }
  }
}

// Text spans that are a class/style SINK — used to scope the otherwise context-free
// concatenation/`.join` detection above. Heuristic bounding (up to the next `;`/newline for a
// bare assignment, or the next `}`/`)` for a braced/call form), not a parser — the same
// tradeoff every other regex in this file makes.
function findClassStyleSinks(text) {
  const spans = []; // { start, text }
  let m;
  // Member-access assignment: el.className = expr; / el.style = expr; — the BARE (non-template)
  // form; el.style.<prop>=/style['prop']= are their own sinks below. Requires a leading `.`, so
  // a plain JSX/HTML literal attribute (`className="tx"`, no dot, nothing to concatenate inside
  // quotes) never becomes a sink here.
  const memberAssignRe = /\.(?:className|class|style)\s*=\s*(?!\{)/g;
  while ((m = memberAssignRe.exec(text))) {
    const start = m.index + m[0].length;
    const rest = text.slice(start);
    const end = rest.search(/[;\n]/);
    spans.push({ start, text: rest.slice(0, end === -1 ? rest.length : end) });
  }
  // JSX/attribute expression container: className={expr} / class={expr} / style={expr}.
  const jsxAttrRe = /(?<!\.)\b(?:className|class|style)\s*=\s*\{/g;
  while ((m = jsxAttrRe.exec(text))) {
    const start = m.index + m[0].length;
    const rest = text.slice(start);
    const end = rest.indexOf('}');
    spans.push({ start, text: rest.slice(0, end === -1 ? rest.length : end) });
  }
  // setAttribute("class"|"style", expr)
  const setAttrRe = /\.setAttribute\(\s*(['"])(?:class|style)\1\s*,\s*/g;
  while ((m = setAttrRe.exec(text))) {
    const start = m.index + m[0].length;
    const rest = text.slice(start);
    const end = rest.indexOf(')');
    spans.push({ start, text: rest.slice(0, end === -1 ? rest.length : end) });
  }
  // .style.<prop> = expr / .style['prop'] = expr
  const stylePropRe = /\.style\s*(?:\.\s*[A-Za-z][\w-]*|\[\s*['"][\w-]+['"]\s*\])\s*=\s*/g;
  while ((m = stylePropRe.exec(text))) {
    const start = m.index + m[0].length;
    const rest = text.slice(start);
    const end = rest.search(/[;\n]/);
    spans.push({ start, text: rest.slice(0, end === -1 ? rest.length : end) });
  }
  // Object.assign(<x>.style, expr)
  const objAssignRe = /\bObject\.assign\(\s*[\w.$]*\.style\s*,\s*/g;
  while ((m = objAssignRe.exec(text))) {
    const start = m.index + m[0].length;
    const rest = text.slice(start);
    const end = rest.indexOf(')');
    spans.push({ start, text: rest.slice(0, end === -1 ? rest.length : end) });
  }
  return spans;
}

function checkSignatures(lock, files, isDerivedAsset) {
  const signatures = Array.isArray(lock.signatures) ? lock.signatures : [];
  // Signature greps target GENERATED SCREEN SOURCE (.html/.jsx/.tsx), not derived token assets —
  // a freshly-captured project has no screens yet; that's a skip, not a failure. Enforced once
  // generation produces source.
  // .css included: library components keep signature treatments (CTA surface, radii) in
  // co-located stylesheets; screens inline theirs in .html — both are signature-bearing source.
  const screenSource = files.filter((f) =>
    (f.ext === '.html' || f.ext === '.jsx' || f.ext === '.tsx' || f.ext === '.css') &&
    !isDerivedAsset(f));
  if (signatures.some((s) => s?.grep) && screenSource.length === 0) {
    add('SKIP', 'signatures', '(src)',
      'no generated screen source (.html/.jsx/.tsx) under --src yet — signature greps are enforced at generation time');
    return;
  }
  for (const sig of signatures) {
    if (!sig?.grep) continue; // judgment-only signatures are the model's job, not the lint's
    // Conditional signatures: `when` is a precondition regex — the grep is enforced only in
    // files that match it (chart rules apply only to screens containing charts). No matching
    // files → the signature is out of scope for this project state, not violated.
    let scope = screenSource;
    if (sig.when) {
      let whenRe = null;
      try { whenRe = new RegExp(sig.when, 'm'); } catch { whenRe = null; }
      scope = screenSource.filter((f) => (whenRe ? whenRe.test(f.content) : f.content.includes(sig.when)));
      if (scope.length === 0) continue;
    }
    let re = null;
    try { re = new RegExp(sig.grep, 'm'); } catch { re = null; }
    const hit = scope.some((f) => (re ? re.test(f.content) : f.content.includes(sig.grep)));
    if (!hit) {
      add('ERROR', 'signatures', '(src)',
        `signature treatment missing: ${sig.rule} — grep /${sig.grep}/ matched nothing in ` +
        (sig.when ? `the ${scope.length} file(s) matching when:/${sig.when}/` : 'generated screen source under --src'));
    }
  }
}

// ================================================================ CLI

function usage() {
  return [
    'Usage: node scripts/adherence-lint.mjs --lock <path/to/design-lock.json> [--src <dir>] [--json]',
    '       node scripts/adherence-lint.mjs --list-sections [--json]',
    '       node scripts/adherence-lint.mjs --self-test',
    '  --src defaults to the lock file\'s directory. Scans .html/.css/.jsx/.tsx/.js/.ts, in any case;',
    '  any other file under it is not read and one SKIP row names its type, unless it is an image,',
    '  a font, a data file, a document, a module script (.mjs/.cjs/.mts/.cts) or a generated bundle.',
    '  --json           stdout is NDJSON only: one {"type":"finding"} line per finding, then one',
    '                   {"type":"summary"} line. Same findings, counts and exit code as the human report.',
    '  --list-sections  print the section registry (name, group, levels each can emit, read from',
    '                   this file\'s own source). No --lock needed; wins over --lock and --self-test.',
    '  --self-test      call-site scan accounting, registry integrity (both directions), level',
    '                   spelling, golden-fixture pass + JSON/human parity. Exit 0 pass, 1 fail.',
    '  Exit: 0 pass · 1 fidelity/lint failure (>=1 ERROR) · 2 setup/usage error',
  ].join('\n');
}

function die2(msg) {
  console.error(`adherence-lint: ${msg}`);
  console.error('exit 2 (setup/usage error)');
  console.error(usage());
  process.exit(2);
}

function parseArgs(argv) {
  const args = { lock: null, src: null, json: false, listSections: false, selfTest: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') args.json = true;
    else if (a === '--list-sections') args.listSections = true;
    else if (a === '--self-test') args.selfTest = true;
    else if (a === '--lock') args.lock = argv[++i];
    else if (a.startsWith('--lock=')) args.lock = a.slice('--lock='.length);
    else if (a === '--src') args.src = argv[++i];
    else if (a.startsWith('--src=')) args.src = a.slice('--src='.length);
    else if (a === '--help' || a === '-h') { console.log(usage()); process.exit(0); }
    else die2(`unknown argument "${a}"`);
  }
  return args;
}

// ---------------------------------------------------------------- registry introspection
//
// --list-sections and --self-test read which levels each section can emit from THIS file's own
// source text, never from a hand-kept list: a list maintained beside the code drifts the first
// time someone adds a finding and forgets the list (the same static technique the scaffold
// gauntlet's evals-files lane uses).
//
// Reading the source takes a small lexer, not a regex over raw text. The first version was a
// regex, and it was fooled three ways: an `add(` inside a string literal counted as a call (so
// a dead section looked alive); a `//` inside a string blanked a real call later on the same
// line; and any call not spelled exactly `'LEVEL', 'section'` (double quotes, a template, a
// ternary, a property lookup, a spread) was dropped silently instead of reported — which let an
// unregistered section pass the very check meant to catch it. So: lex the file into code and
// non-code (comments, strings, template text, regex literals), visit EVERY `add(` in code
// position, and classify each of its first two arguments. A single-quoted literal followed by
// the argument's end is read as a value; anything else is dynamic(<nearest preceding function
// declaration>). Nothing is skipped, and the self-test proves the accounting adds up.
const LEVEL_ORDER = ['ERROR', 'WARN', 'SKIP'];
// A `/` after one of these characters or keywords starts a regex literal; otherwise it is
// division. The standard heuristic — this file never needs the cases it gets wrong, and if it
// ever did, the lexer would end in an unbalanced state and say so (see `clean`).
const REGEX_AFTER_CHAR = new Set([...'(,=:[!&|?{};+-*%<>~^']);
const REGEX_AFTER_WORD = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'void',
  'yield', 'await', 'delete', 'instanceof', 'new', 'throw']);

// Returns { code, strings, clean, why }. `code` is the source with every comment, string body,
// template text and regex body blanked to spaces — newlines and quote characters kept, so
// offsets, line numbers and argument boundaries survive. `${…}` inside a template stays code.
// `strings` maps each '…'/"…" opening offset to { q, value, end }. `clean` is false when the
// lexer ended inside something or with unbalanced braces: it lost track, so nothing it found
// may be trusted.
function lexJs(src) {
  const out = src.split('');
  const strings = new Map();
  const n = src.length;
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '; };
  const done = (clean, why) => ({ code: out.join(''), strings, clean, why });
  const tplStack = []; // brace depth at each open `${`
  let depth = 0;
  let mode = 'code';
  let tplStart = 0;
  let prev = ''; // last significant code character
  let word = ''; // last identifier/keyword read
  let i = 0;
  if (src.startsWith('#!')) { i = src.indexOf('\n'); if (i === -1) i = n; blank(0, i); }
  while (i < n) {
    const c = src[i];
    if (mode === 'tpl') {
      if (c === '\\') { i += 2; continue; }
      if (c === '`') { blank(tplStart, i); mode = 'code'; prev = '`'; word = ''; i += 1; continue; }
      if (c === '$' && src[i + 1] === '{') {
        blank(tplStart, i); tplStack.push(depth); depth += 1; mode = 'code'; prev = '{'; word = ''; i += 2; continue;
      }
      i += 1; continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      const e = src.indexOf('\n', i);
      const end = e === -1 ? n : e;
      blank(i, end); i = end; continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      if (e === -1) return done(false, `unterminated block comment at line ${lineOf(src, i)}`);
      blank(i, e + 2); i = e + 2; continue;
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      if (j >= n || src[j] !== c) return done(false, `unterminated string at line ${lineOf(src, i)}`);
      strings.set(i, { q: c, value: src.slice(i + 1, j), end: j + 1 });
      blank(i + 1, j); prev = c; word = ''; i = j + 1; continue;
    }
    if (c === '`') { mode = 'tpl'; tplStart = i + 1; i += 1; continue; }
    if (c === '/') {
      const isRegex = prev === '' || REGEX_AFTER_CHAR.has(prev) || (/[\w$]/.test(prev) && REGEX_AFTER_WORD.has(word));
      if (!isRegex) { prev = '/'; word = ''; i += 1; continue; }
      let j = i + 1;
      let inClass = false;
      while (j < n && src[j] !== '\n') {
        const d = src[j];
        if (d === '\\') { j += 2; continue; }
        if (d === '[') inClass = true;
        else if (d === ']') inClass = false;
        else if (d === '/' && !inClass) break;
        j += 1;
      }
      if (j >= n || src[j] !== '/') return done(false, `unterminated regex literal at line ${lineOf(src, i)}`);
      blank(i + 1, j);
      j += 1;
      while (j < n && /[a-z]/i.test(src[j])) j += 1; // flags
      prev = ')'; word = ''; i = j; continue; // a regex is a value: a `/` after it is division
    }
    if (c === '{') { depth += 1; prev = c; word = ''; i += 1; continue; }
    if (c === '}') {
      if (tplStack.length && tplStack.at(-1) === depth - 1) { // closes a template's `${`
        tplStack.pop(); depth -= 1; mode = 'tpl'; tplStart = i + 1; i += 1; continue;
      }
      depth -= 1; prev = c; word = ''; i += 1; continue;
    }
    if (/[\w$]/.test(c)) {
      let j = i;
      while (j < n && /[\w$]/.test(src[j])) j += 1;
      word = src.slice(i, j); prev = src[j - 1]; i = j; continue;
    }
    if (!/\s/.test(c)) { prev = c; word = ''; }
    i += 1;
  }
  if (mode !== 'code') return done(false, 'unterminated template literal');
  if (depth !== 0 || tplStack.length) return done(false, `unbalanced braces (depth ${depth} at end of file)`);
  return done(true, null);
}

// One argument starting at `pos` in lexed code: its literal value when it is exactly one
// single-quoted string, else null; and where it ends (the top-level `,` or `)`).
function readArg(code, strings, pos) {
  let p = pos;
  while (p < code.length && /\s/.test(code[p])) p += 1;
  let literal = null;
  const s = strings.get(p);
  if (s && s.q === "'") {
    let q = s.end;
    while (q < code.length && /\s/.test(code[q])) q += 1;
    if (code[q] === ',' || code[q] === ')') literal = s.value;
  }
  let d = 0;
  let j = p;
  for (; j < code.length; j++) {
    const c = code[j];
    if (c === '(' || c === '[' || c === '{') d += 1;
    else if (c === ')' || c === ']' || c === '}') { if (d === 0) break; d -= 1; }
    else if (c === ',' && d === 0) break;
  }
  return { literal, end: j, term: code[j] };
}

// Every `add(` occurrence in this file, accounted for. `tally.raw` counts the raw-text matches;
// each lands in exactly one bucket: inside non-code (comment/string/template/regex), add's own
// definition, or a call site. Call sites carry level/section — the literal value, or null
// when the argument is anything but a single-quoted literal (then the site is dynamic).
function scanAddSites() {
  const src = readFileSync(SELF_PATH, 'utf8');
  const { code, strings, clean, why } = lexJs(src);
  const fns = []; // { name, index } in source order, code positions only
  let m;
  const fnRe = /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g;
  while ((m = fnRe.exec(code))) fns.push({ name: m[1], index: m.index });
  const enclosing = (idx) => {
    let name = '(top level)';
    for (const f of fns) { if (f.index > idx) break; name = f.name; }
    return name;
  };
  const tally = { raw: 0, nonCode: 0, definition: 0 };
  const sites = []; // { level|null, section|null, fn, line }
  const rawRe = /(?<![\w$.])add\s*\(/g;
  while ((m = rawRe.exec(src))) {
    tally.raw += 1;
    if (code.slice(m.index, m.index + 3) !== 'add') { tally.nonCode += 1; continue; }
    if (/\bfunction\s+$/.test(code.slice(Math.max(0, m.index - 30), m.index))) { tally.definition += 1; continue; }
    const a1 = readArg(code, strings, m.index + m[0].length);
    const a2 = a1.term === ',' ? readArg(code, strings, a1.end + 1) : { literal: null };
    sites.push({ level: a1.literal, section: a2.literal, fn: enclosing(m.index), line: lineOf(src, m.index) });
  }
  return { sites, tally, clean, why };
}

const isDynamic = (s) => s.level === null || s.section === null;
const describeSite = (s) => `${s.fn} line ${s.line} (level ${s.level === null ? 'dynamic' : `'${s.level}'`}, section ${s.section === null ? 'dynamic' : `'${s.section}'`})`;

// section → ordered levels; a variable level becomes "dynamic(<function>)".
function sectionLevels(sites) {
  const bySection = new Map();
  for (const s of sites) {
    if (!s.section) continue;
    if (!bySection.has(s.section)) bySection.set(s.section, new Set());
    bySection.get(s.section).add(s.level ?? `dynamic(${s.fn})`);
  }
  const out = new Map();
  for (const [section, set] of bySection) {
    const lits = LEVEL_ORDER.filter((l) => set.has(l));
    const dyn = [...set].filter((l) => !LEVEL_ORDER.includes(l)).sort();
    out.set(section, [...lits, ...dyn]);
  }
  return out;
}

// The registry first, in report order. Then, so the listing never reads more complete than it
// is: any section the source names that the registry does not (group null), and one row per
// call whose SECTION is not a literal (name null, `site` says where). --self-test fails on
// both; this only shows them. A lexer that lost track is a crash-class result (exit 2): a
// listing built from a misread file would be confidently wrong.
function listSections(json) {
  const { sites, clean, why } = scanAddSites();
  if (!clean) {
    console.error(`adherence-lint: cannot read own source for --list-sections: ${why}`);
    console.error('exit 2 (setup/usage error)');
    return 2;
  }
  const levels = sectionLevels(sites);
  const emit = (row, text) => console.log(json ? ndjson(row) : text);
  for (const name of SECTIONS) {
    const group = SECTION_GROUP.get(name);
    const lv = levels.get(name) ?? [];
    emit({ type: 'section', name, group, levels: lv },
      `${name.padEnd(22)} ${group.padEnd(15)} ${lv.length ? lv.join(', ') : '(none)'}`);
  }
  for (const [name, lv] of levels) {
    if (SECTION_GROUP.has(name)) continue;
    emit({ type: 'section', name, group: null, levels: lv },
      `${name.padEnd(22)} ${'(unregistered)'.padEnd(15)} ${lv.join(', ')}`);
  }
  for (const s of sites.filter((x) => x.section === null)) {
    const lv = [s.level ?? `dynamic(${s.fn})`];
    emit({ type: 'section', name: null, group: null, levels: lv, site: `${s.fn} line ${s.line}` },
      `${'(dynamic section)'.padEnd(22)} ${'-'.padEnd(15)} ${lv[0]} — in ${s.fn}, line ${s.line}`);
  }
  if (json) console.log(ndjson({ type: 'summary', sections: SECTIONS.length }));
  return 0;
}

// Registry integrity. The failure this exists for: a test suite that names a rule the gate
// does not have, or a gate that emits a section its own summary does not list, passes every
// run while checking nothing. Checks 5-6 spawn this script rather than calling main()
// in-process, because main() exits the process on a setup error (die2) and accumulates into
// the module-level findings list, either of which would corrupt the test.
function selfTest() {
  const results = []; // { ok, label, detail }
  const check = (ok, label, detail) => results.push({ ok: Boolean(ok), label, detail });

  const { sites, tally, clean, why } = scanAddSites();
  const literal = new Map(); // section → { count, fns:Set }
  for (const s of sites) {
    if (s.section === null) continue;
    const e = literal.get(s.section) ?? { count: 0, fns: new Set() };
    e.count += 1;
    e.fns.add(s.fn);
    literal.set(s.section, e);
  }
  const dynamicSites = sites.filter(isDynamic);

  // 1 — the scan itself is trustworthy: the lexer ended balanced, every raw `add(` match landed
  // in exactly one bucket, and every call site is either literal or dynamic — none skipped.
  // Dynamic sites are legal here (a level chosen from a table is fine); they are listed so a
  // reader sees exactly what the remaining checks could not read.
  const literalCount = sites.length - dynamicSites.length;
  const accounted = tally.raw === tally.nonCode + tally.definition + sites.length && tally.definition === 1;
  check(clean && accounted,
    'the call-site scan accounts for every add( occurrence in this file',
    !clean ? `lexer lost track of the source: ${why}`
      : `${tally.raw} occurrence(s) = ${tally.definition} definition + ${tally.nonCode} in comments/strings/regex + ${sites.length} call site(s); `
        + `call sites = ${literalCount} literal + ${dynamicSites.length} dynamic`
        + (dynamicSites.length ? ` [${dynamicSites.map(describeSite).join('; ')}]` : '')
        + (accounted ? '' : ` — tally does NOT add up (definition count ${tally.definition}, expected 1)`));

  // 2 — a registered section with no call site can never fire, so it reads "ok" forever.
  const dead = SECTIONS.filter((s) => !literal.has(s));
  check(clean && dead.length === 0,
    `every registered section (${SECTIONS.length}) has at least one finding call site`,
    dead.length ? `no call site for: ${dead.join(', ')}` : `${literal.size} distinct literal section names seen`);

  // 3 — an unregistered section's findings sort last (order 99) and never reach the Section
  // summary. A section that is not a literal cannot be proven registered, so it fails too.
  const unregistered = [...literal.keys()].filter((s) => !SECTION_GROUP.has(s));
  const dynSection = sites.filter((s) => s.section === null);
  const problems = [
    ...unregistered.map((s) => `"${s}" is not in SECTIONS (${literal.get(s).count} call site(s) in ${[...literal.get(s).fns].join(', ')}) — its findings print last and are missing from the Section summary`),
    ...dynSection.map((s) => `section is not a single-quoted literal in ${s.fn} (line ${s.line}) — registration cannot be proven statically`),
  ];
  check(clean && problems.length === 0,
    'every section named at a finding call site is registered in SECTIONS',
    problems.length ? problems.join('; ') : `${literal.size} distinct section names, all registered`);

  // 4 — a misspelled level ('EROR') would print a line no consumer's level regex matches and
  // that no RESULT count includes: a finding that exists and is counted nowhere.
  const badLevels = sites.filter((s) => s.level !== null && !LEVEL_ORDER.includes(s.level));
  check(clean && badLevels.length === 0,
    `every literal level at a call site is one of ${LEVEL_ORDER.join(', ')}`,
    badLevels.length ? badLevels.map(describeSite).join('; ') : `${sites.filter((s) => s.level !== null).length} literal level(s), all valid`);

  // 5 — the certified-good fixture passes. It carries WARN/SKIP findings by design (see the
  // raw-hex carve-out in the header), so the bar is "no ERROR, exit 0", not "no findings".
  const golden = join(SKILL_ROOT, 'fixtures', 'golden', 'design-lock.json');
  const run = (extra) => spawnSync(process.execPath, [SELF_PATH, '--lock', golden, ...extra],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const j = run(['--json']);
  let rows = null;
  let parseErr = null;
  try { rows = String(j.stdout ?? '').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l)); }
  catch (e) { parseErr = e.message; }
  const summaries = (rows ?? []).filter((r) => r?.type === 'summary');
  const jFindings = (rows ?? []).filter((r) => r?.type === 'finding');
  const summary = summaries.length === 1 && rows.at(-1) === summaries[0] ? summaries[0] : null;
  const shapeOk = rows !== null && summary !== null && jFindings.length === rows.length - 1;
  const byLevel = (lvl) => jFindings.filter((f) => f.level === lvl).length;
  const countsOk = shapeOk && summary.errors === byLevel('ERROR') && summary.warns === byLevel('WARN')
    && summary.skips === byLevel('SKIP');
  check(j.status === 0 && shapeOk && countsOk && summary.result === 'PASS' && summary.errors === 0,
    `golden fixture passes under --json (${relative(SKILL_ROOT, golden)})`,
    parseErr ? `stdout line is not JSON: ${parseErr}`
      : !shapeOk ? `NDJSON shape wrong: need finding lines then exactly one summary line, last (exit ${j.status}${j.stderr ? `, stderr: ${String(j.stderr).split('\n')[0]}` : ''})`
      : `exit ${j.status}, result ${summary.result}, ${summary.errors} error(s), ${summary.warns} warning(s), ${summary.skips} skipped${countsOk ? '' : ' — summary counts DISAGREE with the finding lines'}`);

  // 6 — JSON/human parity on the same golden run: same (level, section, file, line) tuples,
  // same counts, same exit. Uses eval-correction's human-line regex so the parity proven here
  // is parity with what that consumer actually parses.
  const h = run([]);
  const HUMAN_LINE = /^\[(ERROR|WARN|SKIP)\]\s+(\S+)\s+—\s+(.+)$/;
  const humanTuples = [];
  let resultLine = null;
  for (const line of String(h.stdout ?? '').split('\n')) {
    const m = line.match(HUMAN_LINE);
    if (m) {
      const sep = m[3].indexOf(' — ');
      const loc = (sep === -1 ? m[3] : m[3].slice(0, sep)).match(/^(.*?)(?::(\d+))?$/);
      humanTuples.push(`${m[1]}|${m[2]}|${loc[1]}|${loc[2] ?? ''}`);
    }
    const r = line.match(/^RESULT: (PASS|FAIL) — (\d+) error\(s\), (\d+) warning\(s\), (\d+) skipped/);
    if (r) resultLine = r;
  }
  const jsonTuples = jFindings.map((f) => `${f.level}|${f.section}|${f.file}|${f.line ?? ''}`);
  const a = [...jsonTuples].sort();
  const b = [...humanTuples].sort();
  const tuplesOk = a.length === b.length && a.every((t, i) => t === b[i]);
  const resultOk = resultLine !== null && summary !== null && resultLine[1] === summary.result
    && Number(resultLine[2]) === summary.errors && Number(resultLine[3]) === summary.warns
    && Number(resultLine[4]) === summary.skips;
  check(shapeOk && h.status === j.status && resultLine !== null && tuplesOk && resultOk,
    'golden fixture: --json and human output report the same findings, counts and exit code',
    !shapeOk ? 'JSON run did not parse (see check 5)'
      : resultLine === null ? `human run printed no RESULT line (exit ${h.status})`
      : `${a.length} JSON vs ${b.length} human finding tuple(s)${tuplesOk ? ', identical' : ', DIFFERENT'}; exit ${j.status} vs ${h.status}; RESULT line ${resultOk ? 'matches' : 'DISAGREES with'} the summary`);

  console.log('adherence-lint — self-test');
  results.forEach((r, i) => {
    console.log(`  [${r.ok ? 'PASS' : 'FAIL'}] ${i + 1}. ${r.label}`);
    console.log(`         ${r.detail}`);
  });
  const failed = results.filter((r) => !r.ok).length;
  if (failed) {
    console.log(`\nSELF-TEST: FAIL — ${failed} of ${results.length} check(s) failed (exit 1)`);
    return 1;
  }
  console.log(`\nSELF-TEST: PASS — ${results.length} of ${results.length} checks passed (exit 0)`);
  return 0;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  // Introspection modes need no lock; they set exitCode and return rather than exit(), so
  // buffered stdout is flushed before the process ends.
  if (args.listSections) { process.exitCode = listSections(args.json); return; }
  if (args.selfTest) { process.exitCode = selfTest(); return; }
  if (!args.lock) die2('--lock is required');
  const lockPath = resolve(args.lock);
  if (!existsSync(lockPath) || !statSync(lockPath).isFile()) die2(`lock not found: ${lockPath}`);
  let lock;
  try {
    lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  } catch (e) {
    die2(`unparseable lock ${lockPath}: ${e.message}`);
  }
  if (lock === null || typeof lock !== 'object' || Array.isArray(lock)) die2(`lock ${lockPath} is not a JSON object`);

  const lockDir = dirname(lockPath);
  const srcDir = resolve(args.src ?? lockDir);
  if (!existsSync(srcDir) || !statSync(srcDir).isDirectory()) die2(`--src is not a directory: ${srcDir}`);

  const lockLabel = basename(lockPath);
  const rel = (abs) => {
    const r = relative(srcDir, abs);
    return r && !r.startsWith('..') ? r : abs;
  };

  const unread = [];
  const files = walkSourceFiles(srcDir, unread);
  const htmlFiles = files
    .filter((f) => f.ext === '.html')
    .map((f) => ({ ...f, vis: visibleHtmlText(f.content) }));
  if (files.length === 0) {
    add('WARN', 'raw-hex', '(src)', `no source files found under ${srcDir} — source-adherence and microcopy sections had nothing to scan`);
  }

  // ---- LOCK INVARIANTS
  checkSchemaSanity(lock, lockLabel);
  checkCapsEnforcement(lock, lockLabel);
  checkMaskBudget(lock, lockLabel);
  checkProvenance(lock, lockDir, lockLabel);

  // ---- SOURCE ADHERENCE
  const extraTokenCssPaths = [join(SKILL_ROOT, 'assets', 'tokens.css'), join(lockDir, 'assets', 'tokens.css')];
  checkRawHex(lock, files, rel, tokensCssDescription(extraTokenCssPaths, rel));
  checkCssVars(files, rel, extraTokenCssPaths);
  checkSpacing(files, rel, lock.tokens?.spacing);
  checkTypeScale(lock, files, rel);
  checkPlaceholders(files, rel);
  checkEmDash(htmlFiles, rel);
  checkBannedFonts(lock, lockLabel, files, rel);
  checkContrast(lock, lockLabel);
  checkTransitionAll(files, rel);
  checkA11y(files, htmlFiles, rel);
  checkForbiddenSubstitutes(lock, files, rel);
  const cssFiles = files.filter((f) => f.ext === '.css');
  checkRawMotion(lock, files, rel);
  checkTabularNums(htmlFiles, cssFiles, rel);
  checkTextWrap(htmlFiles, cssFiles, rel);
  checkRadiusArithmetic(lock, files, rel);
  checkSchemeMixing(lock, lockDir, srcDir, files, cssFiles, rel);
  checkExportArtifacts(files, rel);
  checkPhoneRunnable(htmlFiles, cssFiles, rel);
  checkTokenScales(lock, files, rel);

  // ---- MICROCOPY GATE
  checkBannedJargon(lock, htmlFiles, rel);
  checkDisclosures(lock, lockDir, htmlFiles, rel);
  checkRoDiacritics(lock, htmlFiles, rel);
  checkButtonLength(htmlFiles, rel);
  checkSentenceLength(htmlFiles, rel);
  checkColorOnlyStatus(htmlFiles, rel);
  checkContentLock(lock, lockDir, srcDir, rel);
  const isDerivedAsset = derivedAssetTest(lock, lockDir);
  checkSignatures(lock, files, isDerivedAsset);
  checkImageryProvenance(lock, files, rel, isDerivedAsset);
  checkFigIdCoverage(lock, lockDir, lockLabel, rel);
  checkUnreadableValues(files, rel);
  checkUnreadSources(unread, rel);

  // ---- report
  if (!args.json) { // under --json, stdout carries NDJSON only — no header
    console.log('adherence-lint — static gate');
    console.log(`  lock: ${lockPath}`);
    console.log(`  src:  ${srcDir}  (${files.length} source file(s), ${htmlFiles.length} html)\n`);
  }

  const order = new Map(SECTIONS.map((s, i) => [s, i]));
  findings.sort((a, b) => (order.get(a.section) ?? 99) - (order.get(b.section) ?? 99));
  // Sanitize before printing: a lock is an INPUT artifact (skill-scaffold instantiates them,
  // captures come from external design systems) and must not be able to author extra lines —
  // or terminal control sequences — in the gate's own report. Unicode control (\p{Cc}, e.g.
  // ESC/BEL) and format (\p{Cf}, e.g. zero-width/RTL marks) characters are blanked FIRST — an
  // ESC byte is not whitespace, and a raw one would survive the collapse below intact, letting
  // a TTY-rendered ANSI payload (cursor-up + line-erase + fake green PASS) overwrite real report
  // lines even though the captured byte stream stayed clean. Then whitespace — including
  // newlines — is collapsed to single spaces and trimmed, so a note cannot inject a forged
  // `RESULT: PASS …` or `[SKIP] …` line; the 200-char cap keeps it a trailing annotation, not a
  // report of its own.
  const rawNote = typeof lock.lint?.note === 'string'
    ? lock.lint.note.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim()
    : '';
  const note = rawNote ? rawNote.slice(0, 200) : null;

  if (args.json) {
    const count = (level, section) => findings.filter((f) => f.level === level && (section === undefined || f.section === section)).length;
    for (const f of findings) {
      console.log(ndjson({
        type: 'finding', level: f.level, section: f.section, group: SECTION_GROUP.get(f.section) ?? null,
        file: f.file, line: f.line ? f.line : null, detail: f.detail, suggestion: f.suggestion,
      }));
    }
    // Every registered section, in report order. Should a future edit emit an UNREGISTERED
    // section (--self-test check 3 fails on that), it is appended with group null rather than
    // dropped: the human Section summary would omit it, but here the per-section counts must
    // still add up to the totals, or a consumer could not trust either.
    const fired = [...new Set(findings.map((f) => f.section))].filter((s) => !SECTION_GROUP.has(s));
    const sections = {};
    for (const s of [...SECTIONS, ...fired]) {
      sections[s] = { group: SECTION_GROUP.get(s) ?? null, errors: count('ERROR', s), warns: count('WARN', s), skips: count('SKIP', s) };
    }
    const errors = count('ERROR');
    console.log(ndjson({
      type: 'summary', result: errors > 0 ? 'FAIL' : 'PASS', errors, warns: count('WARN'), skips: count('SKIP'),
      files: files.length, html: htmlFiles.length, lock: lockPath, src: srcDir, note, sections,
    }));
    // exitCode + return, not exit(): stdout to a pipe can be asynchronous, and exit() would cut
    // a long NDJSON stream short. Same codes as the human path below.
    process.exitCode = errors > 0 ? 1 : 0;
    return;
  }

  for (const f of findings) {
    const loc = f.line ? `${f.file}:${f.line}` : f.file;
    // detail — suggestion — note: the suggestion re-joins exactly where it was fused before.
    const base = f.suggestion ? `${f.detail} — ${f.suggestion}` : f.detail;
    const detail = note ? `${base} — ${note}` : base;
    console.log(`[${f.level}] ${f.section} — ${loc} — ${detail}`);
  }
  if (findings.length === 0) console.log('No findings.');

  console.log('\nSection summary:');
  for (const s of SECTIONS) {
    const e = findings.filter((f) => f.section === s && f.level === 'ERROR').length;
    const w = findings.filter((f) => f.section === s && f.level === 'WARN').length;
    const k = findings.filter((f) => f.section === s && f.level === 'SKIP').length;
    // Join every non-zero level instead of falling through on the first match — a section
    // that both WARNed and SKIPped (e.g. type-scale: one off-scale size WARN plus a SKIP for
    // declarations it couldn't read) must show both; the old ladder let WARN hide a
    // co-occurring SKIP, and the SKIP is often where a check's real coverage gap is disclosed.
    const parts = [];
    if (e) parts.push(`${e} ERROR`);
    if (w) parts.push(`${w} WARN`);
    if (k) parts.push(`${k} skipped`);
    const status = parts.length ? parts.join(', ') : 'ok';
    console.log(`  ${s.padEnd(22)} ${status}`);
  }

  const errors = findings.filter((f) => f.level === 'ERROR').length;
  const warns = findings.filter((f) => f.level === 'WARN').length;
  const skips = findings.filter((f) => f.level === 'SKIP').length;
  // exitCode + return, never process.exit(), once the report is printed: stdout to a pipe is
  // asynchronous on macOS, and exit() drops whatever the reader has not drained yet. With a slow
  // reader that is everything past the 64 KB pipe buffer — the section summary and the RESULT
  // line included, while the exit code still says 1. Same reason as the introspection modes.
  if (errors > 0) {
    console.log(`\nRESULT: FAIL — ${errors} error(s), ${warns} warning(s), ${skips} skipped (exit 1: fidelity/lint failure — feed the findings back to the model)`);
    process.exitCode = 1;
    return;
  }
  console.log(`\nRESULT: PASS — 0 error(s), ${warns} warning(s), ${skips} skipped (exit 0)`);
  process.exitCode = 0;
}

try {
  main();
} catch (e) {
  console.error(`adherence-lint crashed: ${e.stack || e}`);
  console.error('exit 2 (setup/usage error)');
  process.exit(2);
}
