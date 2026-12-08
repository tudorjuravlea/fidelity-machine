#!/usr/bin/env node
/**
 * capture-figma.mjs — Phase-A capture transformer (CONTRACT.md §3.7).
 *
 * The Figma MCP is model-side (not callable from node). The MODEL calls
 * get_variable_defs / get_metadata / get_screenshot and writes the results into a
 * capture bundle (capture.json). This script is the DETERMINISTIC half of Phase A:
 *
 *   capture.json ──▶ design-lock.json  +  <lockdir>/assets/tokens.css
 *                                      +  <lockdir>/assets/tailwind.tokens.cjs
 *
 * Same input → same output. No fetching, no wall-clock except a defaulted
 * meta.capturedAt when the bundle omits it. Derived assets are re-emitted on every
 * run (hand-editing them is banned by CONTRACT.md — the lock is the only source).
 *
 * TOKEN-NAME MAPPING HEURISTICS (duplicated in --help; keep the two in sync):
 *   Variable names split on "/". The FIRST segment picks the family (case-insensitive):
 *     color|colors|colour|colours   → tokens.colors    Any segment equal to "light"/"dark"
 *                                                      picks the scheme (default light) and is
 *                                                      dropped; remaining segments kebab-join
 *                                                      into the semantic slot:
 *                                                      "Color/Text/Primary" → light["text-primary"].
 *                                                      Value must look like a color (#hex or
 *                                                      rgb()/hsl()/oklch()/lab()/color()); a bare
 *                                                      6/8-digit hex gets "#" prepended + warning.
 *     spacing|space|gap             → tokens.spacing   Numeric px values ("16px" or 16) collected
 *                                                      into the sorted deduplicated scale.
 *     radius|radii|corner|corners   → tokens.radii     slot = remaining segments kebab-joined,
 *                                                      value = px number.
 *     typography|type|font|fonts|text → tokens.typography
 *                                                      Path = FAMILY / ROLE / ... / PROPERTY.
 *                                                      Properties: family; size|font-size (px);
 *                                                      weight|font-weight (number or named:
 *                                                      regular=400, medium=500, semibold=600,
 *                                                      bold=700 …); line-height|leading (unitless;
 *                                                      "150%" → 1.5; px rejected+warned);
 *                                                      letter-spacing|tracking (em; "-1%" → -0.01;
 *                                                      px rejected+warned). Roles missing any of
 *                                                      family/sizePx/weight/lineHeight are DROPPED
 *                                                      with a warning (schema requires all four).
 *                                                      Roles outside the 7-name scale (display,
 *                                                      heading, subheading, body, body-sm, caption,
 *                                                      label) warn but are still emitted.
 *     elevation|shadow|shadows      → tokens.elevation slot → verbatim box-shadow string.
 *     duration|durations            → tokens.motion.durationsMs
 *                                                      slot = remaining segments kebab-joined,
 *                                                      value = ms (150, "150ms"; "0.15s" → 150;
 *                                                      a bare number is ms ONLY under an explicit
 *                                                      duration segment). Anything else warned +
 *                                                      skipped.
 *     easing|easings|curve          → tokens.motion.easings
 *                                                      slot = remaining segments kebab-joined,
 *                                                      value = verbatim CSS easing, shape-checked:
 *                                                      cubic-bezier(x1, y1, x2, y2) with x1/x2 in
 *                                                      [0,1]; linear(stops: one number + up to two
 *                                                      percentages each); steps(n[, position]);
 *                                                      or ease, ease-in, ease-out, ease-in-out,
 *                                                      linear, step-start, step-end. One line, no
 *                                                      nested "(" — anything else warned + skipped.
 *     motion                        → one of the two above: a duration/easing segment anywhere
 *                                                      after it picks the kind and is dropped
 *                                                      ("Motion/Easing/Standard" → easings
 *                                                      ["standard"]). Without one, the value
 *                                                      decides: a time WITH its unit ("2s",
 *                                                      "150ms") → duration, an easing → easing; a
 *                                                      unitless number ("motion/scale/press:
 *                                                      0.98") is warned + skipped, never ms.
 *     opacity|opacities|alpha       → tokens.opacity   0..1, "40%", or a number over 1 up to 100 read
 *                                                      as a percentage (Figma's own form; said in a
 *                                                      warning). Collected into the sorted scale.
 *     blur|blurs                    → tokens.blur      px ("8px" or 8), collected into the sorted scale.
 *     z-index|zindex|z              → tokens.zIndex    slot = remaining segments kebab-joined,
 *                                                      value = an integer.
 *     breakpoint|breakpoints        → tokens.breakpoints
 *                                                      slot = remaining segments kebab-joined,
 *                                                      value = a width in px above 0.
 *   A duration slot "ease-x" next to an easing slot "x" would both be --motion-ease-x in
 *   tokens.css: the duration is warned + skipped.
 *   Fallback: an unprefixed name whose VALUE looks like a color routes to colors (full path as
 *   slot). Everything else is reported as unmapped and skipped — nothing silently disappears.
 *
 * Exit codes (CONTRACT.md): 0 = ok · 2 = setup/usage error.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const DEFAULT_CHROMIUM_BUILD = 'chromium-1228'; // the build cached+verified on this machine; override via capture.chromiumBuild
const CONTRACT_DEFAULT_CAPS = {
  maxPassThreshold: { A: 0.002, B1: 0.005, B2: 0.005 },
  maxTileCeiling: 0.4,
  maxMaskedAreaPct: 0.15,
};
const SEVEN_ROLE_SCALE = new Set(['display', 'heading', 'subheading', 'body', 'body-sm', 'caption', 'label']);
const COLOR_HEX_RE = /^#[0-9a-f]{3,8}$/i;
const COLOR_FN_RE = /^(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color)\(/i;
const BARE_HEX_RE = /^[0-9a-f]{6}(?:[0-9a-f]{2})?$/i;

const FAMILY_OF = new Map(Object.entries({
  color: 'color', colors: 'color', colour: 'color', colours: 'color',
  spacing: 'spacing', space: 'spacing', gap: 'spacing',
  radius: 'radius', radii: 'radius', corner: 'radius', corners: 'radius',
  typography: 'typography', type: 'typography', font: 'typography', fonts: 'typography', text: 'typography',
  elevation: 'elevation', shadow: 'elevation', shadows: 'elevation',
  motion: 'motion',
  duration: 'duration', durations: 'duration',
  easing: 'easing', easings: 'easing', curve: 'easing',
  opacity: 'opacity', opacities: 'opacity', alpha: 'opacity',
  blur: 'blur', blurs: 'blur',
  'z-index': 'zindex', zindex: 'zindex', z: 'zindex',
  breakpoint: 'breakpoint', breakpoints: 'breakpoint',
}));
const EASING_KEYWORDS = new Set(['ease', 'ease-in', 'ease-out', 'ease-in-out', 'linear', 'step-start', 'step-end']);
const STEP_POSITIONS = new Set(['jump-start', 'jump-end', 'jump-none', 'jump-both', 'start', 'end']);
const CSS_NUM_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
const CSS_PCT_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)%$/;

// A CSS easing of a shape the browser parses, checked argument by argument: a keyword;
// cubic-bezier(x1, y1, x2, y2) with x1/x2 in [0,1]; steps(<n>[, <position>]) with n >= 1 (>= 2
// for jump-none); linear() whose every comma-separated stop is one number plus up to two
// percentages. One line, no nested "(". The value is written verbatim into tokens.css, so a
// looser test lets "cubic-bezier(0,0,1,1); } body { … }" close :root and inject a rule into
// every page; and a malformed easing is a --motion-ease-* the browser silently ignores.
// adherence-lint's raw-motion EASE_RE only DETECTS easings in source (fn([^)]*) or a keyword);
// every value accepted here also matches it, so raw-motion can name the token for it.
function isCssEasing(raw) {
  const v = String(raw).trim();
  if (EASING_KEYWORDS.has(v.toLowerCase())) return true;
  const fn = /^(cubic-bezier|linear|steps)\(([^()\r\n;{}]*)\)$/i.exec(v);
  if (!fn) return false;
  const args = fn[2].split(',').map((a) => a.trim());
  const kind = fn[1].toLowerCase();
  if (kind === 'cubic-bezier') {
    return args.length === 4 && args.every((a) => CSS_NUM_RE.test(a)) &&
      [args[0], args[2]].every((x) => Number(x) >= 0 && Number(x) <= 1);
  }
  if (kind === 'steps') {
    if (args.length > 2 || !/^\d+$/.test(args[0])) return false;
    const pos = (args[1] ?? 'end').toLowerCase();
    return STEP_POSITIONS.has(pos) && Number(args[0]) >= (pos === 'jump-none' ? 2 : 1);
  }
  return args.every((stop) => {
    const parts = stop.split(/[ \t]+/);
    const nums = parts.filter((p) => CSS_NUM_RE.test(p)).length;
    const pcts = parts.filter((p) => CSS_PCT_RE.test(p)).length;
    return nums === 1 && pcts <= 2 && nums + pcts === parts.length;
  });
}

const WEIGHT_NAMES = new Map(Object.entries({
  thin: 100, hairline: 100, extralight: 200, ultralight: 200, light: 300,
  normal: 400, regular: 400, book: 400, medium: 500, semibold: 600, demibold: 600,
  bold: 700, extrabold: 800, ultrabold: 800, black: 900, heavy: 900,
}));

const HELP = `capture-figma.mjs — Phase-A capture transformer

The Figma MCP is model-side: the MODEL calls get_variable_defs / get_metadata /
get_screenshot and writes a capture bundle. This script deterministically transforms
that bundle into the frozen SSOT + derived token assets:

  capture.json --> design-lock.json  +  <lockdir>/assets/tokens.css
                                     +  <lockdir>/assets/tailwind.tokens.cjs

Usage:
  node scripts/capture-figma.mjs --input <capture.json> --out <design-lock.json> [--merge]

Flags:
  --input <path>  Capture bundle written by the model after the Figma MCP calls. Required.
  --out <path>    Lock to emit. Refuses to overwrite an existing lock without --merge (exit 2).
  --lock <path>   Alias of --out (invocation uniformity with the other scripts).
  --merge         Deep-merge derived fields into the existing lock at --out. NEVER overwrites
                  the existing screens[] or caps: existing screens pass through byte-identical
                  (captured screens are appended only when their id is new) and caps are kept
                  untouched. meta/tokens/fonts update from the capture; componentMap, content,
                  signatures and donts are preserved.
  --derive        Re-emit derived token assets + provenance receipt from an EXISTING lock at
                  --lock/--out (no capture bundle; mutually exclusive with --input/--merge).
                  Besides the token artifacts, every EXISTING file referenced by fonts[].files
                  and screens[].referenceImage is sha256-fingerprinted into
                  meta.provenance.artifacts (lock-relative paths; missing files skipped
                  silently) so the adherence-lint provenance gate covers them too.
  --help          This text.

Expected capture.json shape (only "variableDefs" is required):
{
  "name": "acme-banking",                  // -> meta.name          (default "captured-system")
  "figmaProject": "https://figma.com/...", // -> meta.figmaProject  (optional)
  "figmaFiles": [{ "fileKey": "K", "nodeIds": ["1:2"], "role": "tokens" }],
  "capturedAt": "2026-07-21",              // -> meta.capturedAt    (default: today)
  "chromiumBuild": "chromium-1228",        // -> meta.chromiumBuild (default "${DEFAULT_CHROMIUM_BUILD}", noted)
  "letterSpacingUnit": "percent",          // unit of BARE Font(...) letterSpacing values: "percent" | "px".
                                           // Figma's MCP drops it; read one text style's unit in Figma.
                                           // Required when any Font(...) composite has a non-zero bare
                                           // letterSpacing (exit 2 otherwise); an inline "%"/"px" wins.
  "variableScopes": {                      // optional: Plugin API Variable.scopes per variableDefs key, as written by
    "Size/Control": ["CORNER_RADIUS"]      // runtime/figma/inventory.js. A numeric value no name family claims is routed
  },                                       // by scope (CORNER_RADIUS -> radii, GAP -> spacing); a family that disagrees
                                           // with the declared scopes is warned, never failed. Any other shape: exit 2.
  "variableDefs": {                        // Figma get_variable_defs, flat name -> value
    "color/light/background": "#F7F6F3",
    "color/dark/background": "#171613",
    "spacing/md": "16",
    "radius/control": "8",
    "typography/heading/family": "Helvetica Neue",
    "typography/heading/size": "26px",
    "typography/heading/weight": "bold",
    "typography/heading/line-height": "1.2",
    "elevation/raised": "0 0 0 1px rgba(0,0,0,0.06)",
    "motion/duration/fast": 150,
    "motion/easing/standard": "cubic-bezier(0.2, 0, 0, 1)"
  },
  "metadata": [                            // Figma get_metadata: ground-truth node rects
    { "figmaNodeId": "1:100", "name": "Header",
      "rect": { "x": 24, "y": 32, "width": 672, "height": 64 } }
    // flat { "id": "1:100", "x": .., "y": .., "width": .., "height": .. } also accepted
  ],
  "screens": [ /* lock-shaped screen objects (see design-lock.schema.json). Each needs at
                  least an "id". figIds[] entries missing "rect" are enriched from
                  metadata[] by figma node id ("1-100" and "1:100" are equivalent). */ ],
  "fonts":   [ /* lock-shaped fonts passthrough — bundle files[] + fontChecks[] before
                  rendering: render.mjs hard-fails (exit 4) without font parity. */ ]
}

Token-name mapping heuristics (variableDefs name -> lock tokens):
  Names split on "/"; the FIRST segment picks the family (case-insensitive).
    color|colors|colour(s)      -> tokens.colors     a "light"/"dark" segment picks the scheme
                                                     (default light) and is dropped; remaining
                                                     segments kebab-join into the semantic slot:
                                                     "Color/Text/Primary" -> light["text-primary"].
                                                     Value must look like a color (#hex, rgb()/
                                                     hsl()/oklch()/lab()/color()); bare 6/8-digit
                                                     hex gets "#" prepended with a warning.
    spacing|space|gap           -> tokens.spacing    numeric px values collected into the sorted,
                                                     deduplicated scale ("16px" and 16 both fine).
    radius|radii|corner(s)      -> tokens.radii      slot = remaining segments kebab-joined,
                                                     value = px number.
    typography|type|font(s)|text -> tokens.typography  path = FAMILY/ROLE/.../PROPERTY.
                                                     family; size|font-size (px); weight|
                                                     font-weight (number or named: regular=400,
                                                     medium=500, semibold=600, bold=700, ...);
                                                     line-height|leading (unitless, "150%" -> 1.5,
                                                     px rejected); letter-spacing|tracking (em,
                                                     "-1%" -> -0.01, px rejected). Roles missing
                                                     any of family/size/weight/line-height are
                                                     dropped with a warning; roles outside the
                                                     7-name scale (display heading subheading
                                                     body body-sm caption label) warn but emit.
    elevation|shadow(s)         -> tokens.elevation  slot -> verbatim box-shadow string.
    duration(s)                 -> tokens.motion.durationsMs
                                                     slot = remaining segments kebab-joined,
                                                     value = ms (150, "150ms"; "0.15s" -> 150;
                                                     a bare number is ms ONLY under an explicit
                                                     duration segment); anything else warned +
                                                     skipped.
    easing(s)|curve             -> tokens.motion.easings
                                                     slot = remaining segments kebab-joined,
                                                     value = verbatim CSS easing, shape-checked:
                                                     cubic-bezier(x1, y1, x2, y2) with x1/x2 in
                                                     [0,1]; linear(stops: one number + up to two
                                                     percentages each); steps(n[, position]);
                                                     or ease, ease-in, ease-out, ease-in-out,
                                                     linear, step-start, step-end. One line, no
                                                     nested "(" - anything else warned + skipped.
    motion                      -> one of the two above: a duration/easing segment after it picks
                                                     the kind and is dropped ("Motion/Easing/
                                                     Standard" -> easings["standard"]). Without
                                                     one, the value decides: a time WITH its
                                                     unit ("2s", "150ms") -> duration, an easing
                                                     -> easing; a unitless number ("motion/scale/
                                                     press: 0.98") is warned + skipped, never ms.
  A duration slot "ease-x" next to an easing slot "x" would both be --motion-ease-x in
  tokens.css: the duration is warned + skipped.
  Fallback: any other name whose VALUE looks like a color routes to colors (full path as slot);
  a numeric value whose variableScopes entry declares CORNER_RADIUS routes to radii (slot = the
  whole name, kebab-cased) and one declaring GAP joins the spacing scale; everything else is
  reported as unmapped and skipped — nothing is silently dropped.

Derived outputs (hand-editing banned — re-run this script instead):
  assets/tokens.css           :root { --<colorSlot>, --space-<px/4> (or --space-<px>px when not
                              on the 4pt grid), --radius-<slot>, --font-<role>-{family,size,
                              weight,line-height,letter-spacing}, --shadow-<slot>,
                              --motion-<slot>: <ms>ms, --motion-ease-<slot>: <easing> } plus a
                              [data-theme="dark"] block overriding the color slots. The motion
                              names are the ones adherence-lint's raw-motion section suggests;
                              an entry that is not one safe CSS declaration (key outside
                              [A-Za-z0-9_-], negative duration, malformed easing) is left out;
                              a lock with no (usable) tokens.motion gets a one-line comment.
                              With tokens.devices: --device-body/-rim/-glass and
                              --device-ground/-ground-alt as var(--<colorSlot>) references (a name
                              that is not a slot in tokens.colors is warned and left out),
                              --device-ground-path (path() of the lock's freeform in a 0..1 box, or the plain half),
                              --device-tilt: <n>deg, --device-zoom-max: <n>.
                              With the optional scales: --opacity-<percent> (0.4 -> --opacity-40),
                              --blur-<px>, --z-<role>, --breakpoint-<name>: <px>px (for script and
                              calc(); a media query cannot read a custom property). An entry that
                              is not one safe declaration is warned and left out.
  assets/tailwind.tokens.cjs  module.exports = { colors, spacing, borderRadius, fontFamily },
                              every value referencing the CSS vars above; plus, when the lock
                              has tokens.motion, transitionDuration { <slot>: 'var(--motion-<slot>)' }
                              and transitionTimingFunction { <slot>: 'var(--motion-ease-<slot>)' };
                              and, with the optional scales, opacity, blur and zIndex reading the
                              variables above and screens { <name>: '<px>px' }.
  Both are written into "assets/" NEXT TO the emitted lock (per-project artifacts live next to
  the project's design-lock.json — CONTRACT.md). With --out at the skill root this is exactly
  the skill's assets/tokens.css.

Fresh-lock defaults: componentMap {}, fonts [] (warned — render.mjs needs fontChecks), caps =
contract defaults { maxPassThreshold A 0.002 / B1 0.005 / B2 0.005, maxTileCeiling 0.4,
maxMaskedAreaPct 0.15 }.

Exit codes (CONTRACT.md): 0 = ok · 2 = setup/usage error (bad flags, unreadable/invalid
capture.json, existing lock without --merge, --merge with no existing lock).
`;

function fail(msg) {
  console.error(`capture-figma: ${msg} (exit 2 — setup/usage error)`);
  process.exit(2);
}

// --- small helpers ------------------------------------------------------

function kebab(s) {
  return String(s).toLowerCase().trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function parsePx(v) {
  const n = parseFloat(String(v).replace(/px\s*$/i, '').trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * A duration in ms: 150, "150ms" or "0.15s" (seconds converted). Anything else → null.
 * requireUnit: a bare number is refused — used where nothing but the value says "this is a time"
 * (a unitless 300 under "motion/" is as likely a spring stiffness, a scale or an opacity).
 */
// A length that is px and nothing else: 8, "8px", "4.5px". "0.5rem" and "48em" are not (parsePx
// above reads any leading number, which is right for Figma's unitless spacing and wrong here).
function parseStrictPx(v) {
  const m = /^(\d*\.?\d+)\s*(?:px)?$/i.exec(String(v).trim());
  return m ? parseFloat(m[1]) : null;
}

// An opacity as a fraction: 0.4, "40%", or a number over 1 up to 100, which is how Figma stores an
// opacity variable. Returns { value, asPercent } or null; the caller says which reading it took.
function parseOpacity(v) {
  const m = /^(\d*\.?\d+)\s*(%?)$/.exec(String(v).trim());
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!m[2] && n <= 1) return { value: n, asPercent: false };
  if (n > 100) return null;
  return { value: Number((n / 100).toFixed(4)), asPercent: !m[2] };
}

function parseMs(v, requireUnit = false) {
  const m = /^(\d*\.?\d+)\s*(ms|s)?$/i.exec(String(v).trim());
  if (!m || (requireUnit && !m[2])) return null;
  const n = parseFloat(m[1]);
  // Round the seconds conversion to 3 places so "0.15s" is 150, not 150.00000000000003.
  return m[2]?.toLowerCase() === 's' ? Math.round(n * 1000 * 1000) / 1000 : n;
}

function looksLikeColor(v) {
  return COLOR_HEX_RE.test(v) || COLOR_FN_RE.test(v);
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** Objects merge recursively; arrays and scalars from `patch` replace. screens/caps are handled OUTSIDE this. */
function deepMerge(base, patch) {
  if (isPlainObject(base) && isPlainObject(patch)) {
    const out = { ...base };
    for (const [k, v] of Object.entries(patch)) out[k] = k in out ? deepMerge(out[k], v) : v;
    return out;
  }
  return patch === undefined ? base : patch;
}

function normNodeId(id) {
  return String(id).replace(/-/g, ':'); // schema allows "1:100" and "1-100"; compare canonically
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

// --- composite Figma value parsers --------------------------------------
// Real get_variable_defs output (verified against a production enterprise system) emits composite
// strings for text styles and effects:
//   "Button": Font(family: "Theme/Typography/Family/Family", style: ..., size: Theme/Typography/Size/Base, weight: 500, lineHeight: 16, letterSpacing: 0)
//   "Light/Elevation/2": Effect(type: DROP_SHADOW, color: Light/Utility/Shadow/Secondary, offset: (0, 1), radius: 1, spread: 0); Effect(...)
// Field values may be quoted strings, numbers, `(x, y)` tuples, or slash-path REFERENCES to
// other variables in the same capture — resolved here (up to 4 hops).

function splitTopLevel(s, sep) {
  const parts = []; let depth = 0; let quote = null; let cur = '';
  for (const ch of s) {
    if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === sep && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

function parseCompositeFields(inner) {
  const fields = {};
  for (const part of splitTopLevel(inner, ',')) {
    const i = part.indexOf(':');
    if (i === -1) continue;
    const key = part.slice(0, i).trim().toLowerCase().replace(/[\s_-]/g, '');
    fields[key] = part.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return fields;
}

function resolveRef(value, variableDefs, warn, name, depth = 0) {
  const v = String(value ?? '').trim();
  if (depth > 4) { warn(`"${name}": reference chain deeper than 4 hops at "${v}" — using verbatim`); return v; }
  if (v.includes('/') && v in variableDefs) {
    return resolveRef(variableDefs[v], variableDefs, warn, name, depth + 1);
  }
  return v;
}

/**
 * `Font(...)` composite -> a typography spec {family, sizePx, weight, lineHeight, letterSpacingEm} or null.
 * letterSpacing unit: an inline "%" or "px" suffix wins; otherwise `letterSpacingUnit` ("percent" | "px",
 * from the capture bundle). Figma text styles may store letter-spacing in either unit and the MCP's
 * composite string drops it, so a non-zero bare value with no declared unit is NOT converted: it is
 * reported through `ambiguous` and the caller refuses the capture (CONTRACT.md §Invocation contract).
 */
function parseFontComposite(name, value, variableDefs, warn, letterSpacingUnit, ambiguous) {
  const m = /^Font\((.*)\)$/s.exec(value.trim());
  if (!m) return null;
  const f = parseCompositeFields(m[1]);
  const family = resolveRef(f.family, variableDefs, warn, name).replace(/^["']|["']$/g, '');
  const sizePx = parsePx(resolveRef(f.size, variableDefs, warn, name));
  const weightRaw = resolveRef(f.weight, variableDefs, warn, name);
  const weight = /^\d+$/.test(weightRaw) ? parseInt(weightRaw, 10) : (WEIGHT_NAMES.get(String(weightRaw).toLowerCase().replace(/[\s_-]/g, '')) ?? null);
  const lhRaw = parseFloat(resolveRef(f.lineheight, variableDefs, warn, name));
  if (!family || sizePx === null || weight === null || !Number.isFinite(lhRaw)) {
    warn(`"${name}": Font(...) composite missing/unresolvable family, size, weight or lineHeight — skipped`);
    return null;
  }
  // Figma lineHeight: values > 4 are px (convert to unitless ratio); <= 4 are already ratios.
  const lineHeight = lhRaw > 4 ? Math.round((lhRaw / sizePx) * 1000) / 1000 : lhRaw;
  const spec = { family, sizePx, weight, lineHeight };
  const lsText = resolveRef(f.letterspacing, variableDefs, warn, name);
  const lsRaw = parseFloat(lsText);
  if (Number.isFinite(lsRaw) && lsRaw !== 0) {
    const unit = /%\s*$/.test(lsText) ? 'percent' : /px\s*$/i.test(lsText) ? 'px' : letterSpacingUnit;
    if (unit === 'percent') spec.letterSpacingEm = Math.round((lsRaw / 100) * 1e6) / 1e6;
    else if (unit === 'px') spec.letterSpacingEm = Math.round((lsRaw / sizePx) * 10000) / 10000;
    else ambiguous.push({ name, value: lsRaw, sizePx });
  }
  return spec;
}

/** `Effect(...); Effect(...)` chain -> a CSS box-shadow string, or null if not an effect chain. */
function parseEffectComposite(name, value, variableDefs, warn) {
  const layers = splitTopLevel(value.trim(), ';').filter((l) => l.startsWith('Effect('));
  if (layers.length === 0) return null;
  const shadows = [];
  for (const layer of layers) {
    const m = /^Effect\((.*)\)$/s.exec(layer);
    if (!m) { warn(`"${name}": malformed Effect layer "${layer.slice(0, 40)}…" — layer skipped`); continue; }
    const f = parseCompositeFields(m[1]);
    if ((f.type ?? '').toUpperCase() !== 'DROP_SHADOW') {
      warn(`"${name}": Effect type "${f.type}" unsupported (only DROP_SHADOW) — layer skipped`);
      continue;
    }
    let color = resolveRef(f.color, variableDefs, warn, name);
    if (BARE_HEX_RE.test(color)) color = `#${color}`;
    if (!looksLikeColor(color)) { warn(`"${name}": Effect color "${f.color}" did not resolve to a color — layer skipped`); continue; }
    const off = /\(?\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)?/.exec(f.offset ?? '');
    const radius = parsePx(f.radius ?? '0') ?? 0;
    const spread = parsePx(f.spread ?? '0') ?? 0;
    if (!off) { warn(`"${name}": Effect offset "${f.offset}" unparseable — layer skipped`); continue; }
    shadows.push(`${off[1]}px ${off[2]}px ${radius}px ${spread}px ${color}`);
  }
  return shadows.length > 0 ? shadows.join(', ') : null;
}

/** Derive fonts[] (schema shape) from the emitted typography roles — files[] left for the user to fill. */
function deriveFonts(typography, warn) {
  const families = new Map();
  for (const spec of Object.values(typography)) {
    const f = families.get(spec.family) ?? { weights: new Set(), checks: new Set() };
    f.weights.add(spec.weight);
    f.checks.add(`${spec.weight} ${spec.sizePx}px "${spec.family}"`);
    families.set(spec.family, f);
  }
  const fonts = [...families.entries()].map(([family, f]) => ({
    family,
    files: [],
    weights: [...f.weights].sort((a, b) => a - b),
    fontChecks: [...f.checks].slice(0, 4),
  }));
  if (fonts.length > 0) {
    warn(`fonts[] derived from typography (${fonts.map((f) => `"${f.family}"`).join(', ')}) — files[] is EMPTY: ` +
      'bundle the woff2 paths before rendering, or ensure the family is installed (render.mjs metric-probes absent families and exits 4)');
  }
  return fonts;
}

/** Legacy illustration/ramp variables (e.g. "light-theme/yellow/base/tone 03") — reference data, not semantic tokens. */
function isReferenceRamp(name) {
  return /^[a-z][\w ]*theme\b/.test(name) || /\btone \d/i.test(name) || /^flag overlay\b/i.test(name);
}

// --- token derivation ---------------------------------------------------

// Plugin API Variable.scopes -> the token family the author declared for it. Scopes with no lock
// family (WIDTH_HEIGHT, TEXT_CONTENT, EFFECT_FLOAT, which is a shadow's blur as often as a layer's, …)
// and ALL_SCOPES say nothing and are ignored.
const SCOPE_FAMILY = new Map(Object.entries({
  CORNER_RADIUS: 'radius', GAP: 'spacing', OPACITY: 'opacity',
  ALL_FILLS: 'color', FRAME_FILL: 'color', SHAPE_FILL: 'color', TEXT_FILL: 'color', STROKE_COLOR: 'color', EFFECT_COLOR: 'color',
  FONT_FAMILY: 'typography', FONT_STYLE: 'typography', FONT_WEIGHT: 'typography', FONT_SIZE: 'typography', LINE_HEIGHT: 'typography', LETTER_SPACING: 'typography',
}));
const declaredFamilies = (scopes) => new Set((scopes ?? []).map((sc) => SCOPE_FAMILY.get(String(sc).toUpperCase())).filter(Boolean));

function deriveTokens(variableDefs, warn, letterSpacingUnit, variableScopes = {}) {
  const ambiguousLetterSpacing = []; // Font(...) roles whose bare letterSpacing has no declared unit
  let scopeRouted = 0; let scopeDisagreements = 0;
  const light = {}; const dark = {};
  const spacing = new Set();
  const radii = {};
  const typoRoles = {}; // role -> partial spec
  const elevation = {};
  const durationsMs = {}; const easings = {};
  const opacity = new Set(); const blur = new Set();
  const zIndex = {}; const breakpoints = {};
  const putOpacity = (value, name) => {
    const o = parseOpacity(value);
    if (o === null) { warn(`"${name}": "${value}" is not an opacity (0 to 1, a percentage, or a number up to 100) — skipped`); return false; }
    if (o.asPercent) warn(`"${name}": ${value} is over 1, so it is read as ${value}% (opacity ${o.value}), which is how Figma stores an opacity variable`);
    opacity.add(o.value);
    return true;
  };
  let unmapped = 0;
  let referenceRamps = 0;

  const putColor = (schemeSegs, slotSegs, rawValue, name) => {
    let value = rawValue;
    if (!looksLikeColor(value)) {
      if (BARE_HEX_RE.test(value)) { value = `#${value}`; warn(`"${name}": bare hex "${rawValue}" — prepended "#"`); }
      else { warn(`"${name}": value "${rawValue}" does not look like a color — skipped`); return; }
    }
    const scheme = schemeSegs.includes('dark') ? 'dark' : 'light';
    const slot = kebab(slotSegs.join('-'));
    if (!slot) { warn(`"${name}": no slot name left after scheme/family segments — skipped`); return; }
    const target = scheme === 'dark' ? dark : light;
    if (slot in target && target[slot] !== value) warn(`"${name}": ${scheme}.${slot} redefined (was ${target[slot]}, now ${value}) — last one wins`);
    target[slot] = value;
  };

  for (const [rawName, rawValue] of Object.entries(variableDefs)) {
    const name = String(rawName).trim();
    const value = typeof rawValue === 'number' ? String(rawValue) : String(rawValue ?? '').trim();
    if (!name || !value) { warn(`"${rawName}": empty name or value — skipped`); unmapped++; continue; }

    const segs = name.split('/').map((s) => s.trim()).filter(Boolean);
    const family = FAMILY_OF.get(segs[0]?.toLowerCase());
    const rest = segs.slice(1);
    const declared = declaredFamilies(variableScopes[rawName] ?? variableScopes[name]);
    if (family && declared.size > 0 && !declared.has(family === 'duration' || family === 'easing' ? 'motion' : family)) {
      scopeDisagreements++;
      warn(`"${name}": the name routes it to ${family} but its declared scopes (${(variableScopes[rawName] ?? variableScopes[name]).join(', ')}) say ${[...declared].join('/')} — routed by name; check which is wrong`);
    }

    if (family === 'color') {
      const schemeSegs = rest.filter((s) => /^(light|dark)$/i.test(s)).map((s) => s.toLowerCase());
      const slotSegs = rest.filter((s) => !/^(light|dark)$/i.test(s));
      putColor(schemeSegs, slotSegs, value, name);
    } else if (family === 'spacing') {
      const n = parsePx(value);
      if (n === null) { warn(`"${name}": non-numeric spacing value "${value}" — skipped`); unmapped++; }
      else spacing.add(n);
    } else if (family === 'radius') {
      const slot = kebab(rest.join('-'));
      const n = parsePx(value);
      if (!slot || n === null) { warn(`"${name}": needs a slot and a numeric px value — skipped`); unmapped++; }
      else radii[slot] = n;
    } else if (family === 'typography') {
      if (rest.length < 2) {
        // e.g. "text/primary: #111" — no ROLE/PROPERTY pair; a color-looking value falls back to colors
        if (looksLikeColor(value) || BARE_HEX_RE.test(value)) {
          const schemeSegs = segs.filter((s) => /^(light|dark)$/i.test(s)).map((s) => s.toLowerCase());
          const slotSegs = segs.filter((s) => !/^(light|dark)$/i.test(s));
          warn(`"${name}": typography-family prefix but color value — routed to colors`);
          putColor(schemeSegs, slotSegs, value, name);
        } else { warn(`"${name}": typography name needs FAMILY/ROLE/PROPERTY — skipped`); unmapped++; }
        continue;
      }
      const role = kebab(rest[0]);
      const prop = rest[rest.length - 1].toLowerCase().replace(/[\s_-]/g, '');
      const spec = (typoRoles[role] ??= {});
      if (prop === 'family' || prop === 'fontfamily') {
        spec.family = value.replace(/^["']|["']$/g, '');
      } else if (prop === 'size' || prop === 'fontsize' || prop === 'sizepx') {
        const n = parsePx(value);
        if (n === null) warn(`"${name}": non-numeric size "${value}" — skipped`); else spec.sizePx = n;
      } else if (prop === 'weight' || prop === 'fontweight') {
        const named = WEIGHT_NAMES.get(value.toLowerCase().replace(/[\s_-]/g, ''));
        const n = named ?? (/^\d+$/.test(value) ? parseInt(value, 10) : null);
        if (n === null) warn(`"${name}": unrecognized weight "${value}" — skipped`); else spec.weight = n;
      } else if (prop === 'lineheight' || prop === 'leading') {
        if (/px\s*$/i.test(value)) warn(`"${name}": line-height in px not supported (schema wants unitless) — skipped`);
        else if (/%$/.test(value)) spec.lineHeight = parseFloat(value) / 100;
        else { const n = parseFloat(value); if (Number.isFinite(n)) spec.lineHeight = n; else warn(`"${name}": bad line-height "${value}" — skipped`); }
      } else if (prop === 'letterspacing' || prop === 'tracking') {
        if (/px\s*$/i.test(value)) warn(`"${name}": letter-spacing in px not supported (schema wants em; use % or em) — skipped`);
        else if (/%$/.test(value)) spec.letterSpacingEm = parseFloat(value) / 100;
        else { const n = parseFloat(String(value).replace(/em\s*$/i, '')); if (Number.isFinite(n)) spec.letterSpacingEm = n; else warn(`"${name}": bad letter-spacing "${value}" — skipped`); }
      } else {
        warn(`"${name}": unknown typography property "${rest[rest.length - 1]}" — skipped`);
        unmapped++;
      }
    } else if (family === 'opacity') {
      if (!putOpacity(value, name)) unmapped++;
    } else if (family === 'blur') {
      const n = parseStrictPx(value);
      if (n === null) { warn(`"${name}": blur "${value}" is not a px value — skipped`); unmapped++; }
      else blur.add(n);
    } else if (family === 'zindex') {
      const slot = kebab(rest.join('-'));
      if (!slot || !/^-?\d+$/.test(value)) { warn(`"${name}": a z-index needs a role and an integer value — skipped`); unmapped++; }
      else zIndex[slot] = parseInt(value, 10);
    } else if (family === 'breakpoint') {
      const slot = kebab(rest.join('-'));
      const n = parseStrictPx(value);
      if (!slot || n === null || n <= 0) { warn(`"${name}": a breakpoint needs a name and a width in px above 0 — skipped`); unmapped++; }
      else breakpoints[slot] = n;
    } else if (family === 'elevation') {
      const slot = kebab(rest.join('-')) || 'default';
      // Real captures emit Effect(...) composites here; verbatim box-shadow strings pass through.
      elevation[slot] = value.startsWith('Effect(')
        ? (parseEffectComposite(name, value, variableDefs, warn) ?? value)
        : value;
    } else if (family === 'motion' || family === 'duration' || family === 'easing') {
      // Under a bare "motion" prefix the kind comes from a duration/easing segment (dropped from
      // the slot), else from the value; "duration/…" and "easing/…" name it themselves.
      let kind = family === 'motion' ? null : family;
      const slotSegs = [];
      for (const s of rest) {
        const k = FAMILY_OF.get(s.toLowerCase());
        if (family === 'motion' && kind === null && (k === 'duration' || k === 'easing')) kind = k;
        else slotSegs.push(s);
      }
      // When only the value can say what it is, a duration must carry its unit (see parseMs).
      if (kind === null) kind = parseMs(value, true) !== null ? 'duration' : (isCssEasing(value) ? 'easing' : null);
      const slot = kebab(slotSegs.join('-'));
      if (kind === null && parseMs(value) !== null) {
        warn(`"${name}": unitless number "${value}" under a bare "motion" prefix — not taken as a duration (it may be a stiffness, a scale or an opacity); write "${value}ms" / "${value}s" or name it motion/duration/… — skipped`);
        unmapped++;
      } else if (kind === null) { warn(`"${name}": motion value ${JSON.stringify(value)} is neither a duration with a unit nor a CSS easing — unmapped`); unmapped++; }
      else if (!slot) { warn(`"${name}": no slot name left after the motion family segments — skipped`); unmapped++; }
      else if (kind === 'duration') {
        const ms = parseMs(value);
        if (ms === null) { warn(`"${name}": duration "${value}" is not a time (150, "150ms" or "0.15s") — skipped`); unmapped++; }
        else {
          if (slot in durationsMs && durationsMs[slot] !== ms) warn(`"${name}": durationsMs.${slot} redefined (was ${durationsMs[slot]}, now ${ms}) — last one wins`);
          durationsMs[slot] = ms;
        }
      } else if (!isCssEasing(value)) {
        warn(`"${name}": easing ${JSON.stringify(value)} is not a well-formed CSS easing (cubic-bezier(x1, y1, x2, y2) with x1/x2 in [0,1], linear(<stops>), steps(<n>[, <position>]) or a keyword, on one line) — skipped`); unmapped++;
      } else {
        if (slot in easings && easings[slot] !== value) warn(`"${name}": easings.${slot} redefined (was ${easings[slot]}, now ${value}) — last one wins`);
        easings[slot] = value;
      }
    } else if (isReferenceRamp(name)) {
      referenceRamps++; // illustration/ramp data (e.g. "light-theme/yellow/base/tone 03") — summarized once below
    } else if (value.startsWith('Font(')) {
      // Composite text style: the variable NAME is the role (e.g. "Headline 1", "Body 2/Default", "Button").
      const spec = parseFontComposite(name, value, variableDefs, warn, letterSpacingUnit, ambiguousLetterSpacing);
      if (spec) {
        const role = kebab(name);
        if (typoRoles[role]) warn(`"${name}": typography role "${role}" redefined by Font(...) composite — composite wins`);
        typoRoles[role] = spec;
      } else unmapped++;
    } else if (value.startsWith('Effect(')) {
      // Composite effect chain: scheme-prefixed names keep light as default, dark gets a "dark-" slot prefix.
      const shadow = parseEffectComposite(name, value, variableDefs, warn);
      if (shadow) {
        const schemeSegs = segs.filter((s) => /^(light|dark)$/i.test(s)).map((s) => s.toLowerCase());
        const slotSegs = segs.filter((s) => !/^(light|dark)$/i.test(s));
        const slot = (schemeSegs.includes('dark') ? 'dark-' : '') + (kebab(slotSegs.join('-')) || 'default');
        elevation[slot] = shadow;
      } else unmapped++;
    } else if (looksLikeColor(value)) {
      // no recognized family prefix, but the value is a color — keep the full path as the slot
      const schemeSegs = segs.filter((s) => /^(light|dark)$/i.test(s)).map((s) => s.toLowerCase());
      const slotSegs = segs.filter((s) => !/^(light|dark)$/i.test(s));
      putColor(schemeSegs, slotSegs, value, name);
    } else if (declared.has('radius') && parsePx(value) !== null) {
      // no family in the name, but the author scoped the variable to corner radii: route by scope
      const slot = kebab(segs.join('-'));
      radii[slot] = parsePx(value); scopeRouted++;
      warn(`"${name}": routed to radii.${slot} by its CORNER_RADIUS scope (no family in the name)`);
    } else if (declared.has('spacing') && parsePx(value) !== null) {
      spacing.add(parsePx(value)); scopeRouted++;
      warn(`"${name}": joined the spacing scale by its GAP scope (no family in the name)`);
    } else if (declared.has('opacity') && parseOpacity(value) !== null) {
      putOpacity(value, name); scopeRouted++;
      warn(`"${name}": joined the opacity scale by its OPACITY scope (no family in the name)`);
    } else {
      warn(`"${name}": no family prefix matched and value is not a color — unmapped`);
      unmapped++;
    }
  }
  if (referenceRamps > 0) {
    warn(`${referenceRamps} reference-ramp variable(s) (illustration palettes like "light-theme/yellow/base/tone 03") skipped — not semantic tokens`);
  }

  // Drop typography roles missing schema-required fields; warn about off-scale role names.
  const typography = {};
  for (const [role, spec] of Object.entries(typoRoles)) {
    const missing = ['family', 'sizePx', 'weight', 'lineHeight'].filter((k) => !(k in spec));
    if (missing.length > 0) { warn(`typography role "${role}": missing ${missing.join(', ')} — role dropped (schema requires all four)`); continue; }
    if (!SEVEN_ROLE_SCALE.has(role)) warn(`typography role "${role}" is outside the 7-name scale (display|heading|subheading|body|body-sm|caption|label) — emitted anyway; the lint may flag it`);
    typography[role] = spec;
  }

  // Canonical aliasing: real systems namespace their slots (Surface/Tint/Solid/Utility — e.g.
  // e.g. "Light/Surface/Background" -> surface-background). The schema's canonical 16-token
  // names (background, text1, accent…) are what the contrast check and downstream scripts
  // target — alias them from well-known namespaced patterns, only where the canonical slot
  // isn't already present. Aliases share the same value; both names are emitted.
  const CANONICAL_ALIASES = [
    ['background', ['surface-background']],
    ['surface1', ['surface-baseline']],
    ['surface2', ['surface-foreground']],
    ['text1', ['tint-primary']],
    ['text2', ['tint-secondary']],
    ['text3', ['tint-tertiary']],
    ['accent', ['surface-accent']],
    ['border', ['utility-border-regular-primary', 'border-regular-primary']],
    ['error', ['solid-danger']],
    ['success', ['solid-success']],
    ['warning', ['solid-warning']],
    ['error-bg', ['surface-danger']],
    ['success-bg', ['surface-success']],
    ['warning-bg', ['surface-warning']],
  ];
  for (const scheme of [light, dark]) {
    const applied = [];
    for (const [canonical, sources] of CANONICAL_ALIASES) {
      if (canonical in scheme) continue;
      const src = sources.find((s) => s in scheme);
      if (src) { scheme[canonical] = scheme[src]; applied.push(`${canonical}←${src}`); }
    }
    if (applied.length > 0) {
      warn(`canonical aliases derived for ${scheme === dark ? 'dark' : 'light'}: ${applied.join(', ')}`);
    }
  }

  const tokens = { colors: { light } };
  if (Object.keys(dark).length > 0) tokens.colors.dark = dark;
  if (Object.keys(light).length === 0) warn('no light-scheme colors derived — tokens.colors.light is empty (schema-valid but almost certainly wrong)');
  if (spacing.size > 0) tokens.spacing = [...spacing].sort((a, b) => a - b);
  if (Object.keys(radii).length > 0) tokens.radii = radii;
  if (Object.keys(typography).length > 0) tokens.typography = typography;
  if (Object.keys(elevation).length > 0) tokens.elevation = elevation;
  // The four optional scales, in the schema's order; absent when the capture holds none, so a
  // system that never declared them gets the lock and the derived files it always got.
  if (opacity.size > 0) tokens.opacity = [...opacity].sort((a, b) => a - b);
  if (blur.size > 0) tokens.blur = [...blur].sort((a, b) => a - b);
  if (Object.keys(zIndex).length > 0) tokens.zIndex = zIndex;
  if (Object.keys(breakpoints).length > 0) tokens.breakpoints = breakpoints;
  // tokens.css names a duration --motion-<slot> and an easing --motion-ease-<slot>, so a duration
  // slot "ease-x" and an easing slot "x" would declare the same property and the later one would
  // silently win. Refuse the duration and say so: the author renames one of the two.
  for (const slot of Object.keys(durationsMs)) {
    if (slot.startsWith('ease-') && slot.slice(5) in easings) {
      warn(`durationsMs.${slot} and easings.${slot.slice(5)} would both be --motion-ease-${slot.slice(5)} in tokens.css — the duration is skipped; rename one of them`);
      delete durationsMs[slot];
      unmapped++;
    }
  }
  if (Object.keys(durationsMs).length > 0 || Object.keys(easings).length > 0) {
    tokens.motion = {};
    if (Object.keys(durationsMs).length > 0) tokens.motion.durationsMs = durationsMs;
    if (Object.keys(easings).length > 0) tokens.motion.easings = easings;
  }
  return { tokens, unmapped, ambiguousLetterSpacing, scopeRouted, scopeDisagreements };
}

// --- screens enrichment -------------------------------------------------

function rectFromMetadata(m) {
  if (!isPlainObject(m)) return null;
  const r = isPlainObject(m.rect) ? m.rect : m;
  const { x, y, width, height } = r;
  return [x, y, width, height].every(Number.isFinite) ? { x, y, width, height } : null;
}

/** Fill missing figIds[].rect from metadata ground truth (Figma get_metadata). */
function enrichScreens(screens, metadata, warn) {
  const rects = new Map();
  for (const m of metadata) {
    const id = m?.figmaNodeId ?? m?.id ?? m?.nodeId;
    const rect = rectFromMetadata(m);
    if (id && rect) rects.set(normNodeId(id), rect);
    else warn(`metadata entry ${JSON.stringify(m).slice(0, 80)}… lacks a node id or a numeric rect — ignored`);
  }
  let filled = 0;
  for (const screen of screens) {
    for (const fig of screen.figIds ?? []) {
      if (!fig.rect && fig.figmaNodeId && rects.has(normNodeId(fig.figmaNodeId))) {
        fig.rect = rects.get(normNodeId(fig.figmaNodeId));
        filled++;
      }
    }
  }
  return filled;
}

// --- derived assets -----------------------------------------------------

function spacingVarName(px) { return px % 4 === 0 ? `--space-${px / 4}` : `--space-${px}px`; }
function spacingTwKey(px) { return px % 4 === 0 ? String(px / 4) : `${px}px`; }
function quoteFamily(f) { return /^["']/.test(f) ? f : (/[^\w-]/.test(f) ? `"${f}"` : f); }
// adherence-lint's raw-motion filter (finite numbers, non-empty strings) with the lock key used
// as-is, so every --motion-<name> / --motion-ease-<name> emitted here is a name that section can
// suggest. Stricter than the lint in one way: an entry that cannot be written as one safe CSS
// declaration (a key outside [A-Za-z0-9_-], a negative duration, a malformed easing) is left out,
// because --derive emits from a lock that may have been hand-edited, and a verbatim value
// carrying "; }" would close :root in every page that loads tokens.css. capture never writes
// such an entry (it validates and warns); a lock that holds one is invalid input to fix there.
function motionEntries(tokens) {
  const m = tokens.motion;
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const safeName = ([k]) => /^[A-Za-z0-9_-]+$/.test(k);
  return {
    declared: isObj(m),
    durations: isObj(m?.durationsMs) ? Object.entries(m.durationsMs).filter(([, v]) => typeof v === 'number' && Number.isFinite(v) && v >= 0).filter(safeName) : [],
    easings: isObj(m?.easings) ? Object.entries(m.easings).filter(([, v]) => typeof v === 'string' && v.trim() !== '' && isCssEasing(v)).filter(safeName) : [],
  };
}

// tokens.devices → the custom properties runtime/motion/devices.css reads through a piece's
// --piece-device-* roles. Colour roles are NAMES of slots in tokens.colors (light or dark), emitted
// as var(--<slot>) so the dark block re-colours them too; a name that is no slot is warned and left
// out (the css-vars lint then names the missing variable in the piece). The ground path is SVG path
// data in a 0..1 box (devices.css draws the half as an <svg viewBox="0 0 1 1"> whose <path> takes it as
// its CSS `d`) and is emitted only when it holds nothing but path characters, so a lock cannot author
// a CSS declaration through it; without one the plain half is emitted. Pure; the warnings come back for the caller to print.
export function deviceEntries(tokens) {
  const d = tokens?.devices;
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(d)) return { declared: false, colours: [], values: [], warnings: [] };
  const slots = new Set([...Object.keys(tokens.colors?.light ?? {}), ...Object.keys(tokens.colors?.dark ?? {})]);
  const colours = [], warnings = [];
  const role = (prop, name, where) => {
    if (typeof name !== 'string' || !slots.has(name)) { warnings.push(`tokens.devices.${where} names \"${name}\" which is no slot in tokens.colors — --device-${prop} omitted`); return; }
    colours.push([prop, name]);
  };
  role('body', d.finish?.body, 'finish.body');
  role('rim', d.finish?.rim, 'finish.rim');
  role('glass', d.finish?.glass, 'finish.glass');
  role('ground', d.ground?.panel, 'ground.panel');
  role('ground-alt', d.ground?.alt, 'ground.alt');
  const values = [];
  const path = d.ground?.path;
  if (path !== undefined) {
    if (typeof path === 'string' && /^[MmLlHhVvCcSsQqTtAaZz0-9 ,.eE+-]+$/.test(path.trim()) && path.trim() !== '') values.push(['ground-path', `path('${path.trim()}')`]);
    else warnings.push('tokens.devices.ground.path is not SVG path data (letters, digits, spaces, commas, dots, signs) — --device-ground-path omitted');
  } else values.push(['ground-path', "path('M0 0H1V1H0Z')"]);   // the engine's plain half: the whole 0..1 box
  const tilt = d.tiltDeg ?? 10, zoom = d.zoomMax ?? 1.4;
  if (typeof tilt === 'number' && Number.isFinite(tilt)) values.push(['tilt', `${tilt}deg`]); else warnings.push('tokens.devices.tiltDeg is not a number — --device-tilt omitted');
  if (typeof zoom === 'number' && Number.isFinite(zoom) && zoom >= 1) values.push(['zoom-max', String(zoom)]); else warnings.push('tokens.devices.zoomMax is not a number of at least 1 — --device-zoom-max omitted');
  return { declared: true, colours, values, warnings };
}

// tokens.opacity / blur / zIndex / breakpoints → what the three derived files write. Like
// motionEntries, an entry that could not be one safe CSS declaration is left out (a lock may have
// been edited by hand before --derive), and here each one is named in a warning. A list value is
// keyed by its own number: opacity by its percentage (0.4 → 40, 0.725 → 72-5), blur by its px.
// Pure; the warnings come back for the caller to print.
export function scaleEntries(tokens) {
  const warnings = [];
  const key = (n) => String(Number(n.toFixed(2))).replace('.', '-');
  const list = (family, ok, toKey) => (Array.isArray(tokens?.[family]) ? tokens[family] : []).filter((v) => {
    if (typeof v === 'number' && Number.isFinite(v) && ok(v)) return true;
    warnings.push(`tokens.${family} holds ${JSON.stringify(v)}, which is not a value of that scale — left out of the derived files`);
    return false;
  }).map((v) => [toKey(v), v]);
  const named = (family, ok) => Object.entries(tokens?.[family] !== null && typeof tokens?.[family] === 'object' && !Array.isArray(tokens[family]) ? tokens[family] : {}).filter(([k, v]) => {
    if (/^[A-Za-z0-9_-]+$/.test(k) && typeof v === 'number' && Number.isFinite(v) && ok(v)) return true;
    warnings.push(`tokens.${family}[${JSON.stringify(k)}] = ${JSON.stringify(v)} is not one safe declaration — left out of the derived files`);
    return false;
  });
  return {
    opacity: list('opacity', (v) => v >= 0 && v <= 1, (v) => key(v * 100)),
    blur: list('blur', (v) => v >= 0, key),
    zIndex: named('zIndex', Number.isInteger),
    breakpoints: named('breakpoints', (v) => v > 0),
    warnings,
  };
}

// What the three derived files say of where they come from: the path of the lock, its name and
// its capture date. tokens.css and tailwind.tokens.cjs hold it in a comment, tokens.dtcg.json in a string.
function derivedFrom(lockRef, lockName, capturedAt) { return `DERIVED from ${lockRef} ("${lockName}", captured ${capturedAt})`; }

// Every declaration tokens.css takes from a lock as it stands, family by family, each as
// [where its name is in the lock, the property, where its value is, the value as it is written].
// emitTokensCss writes these rows and tokenBreakout reads these rows, so what is checked is what
// is written. `wrong` names the first family or value that is not of the shape a lock holds
// (design-lock.schema.json); what is wrong gives no row.
function tokenRows(tokens) {
  let wrong = null;
  const not = (at, want, v) => { wrong ??= [at, want, v]; };
  const named = (at, v) => {
    if (v === undefined || v === null) return [];
    if (!isPlainObject(v)) { not(at, 'an object of named values', v); return []; }
    return Object.entries(v);
  };
  const text = (at, v) => { if (typeof v === 'string') return true; not(at, 'a string', v); return false; };
  const number = (at, v) => { if (typeof v === 'number' && Number.isFinite(v)) return true; not(at, 'a number', v); return false; };
  const rows = { light: [], spacing: [], radii: [], typography: [], elevation: [], dark: [] };
  const colors = Object.fromEntries(named('tokens.colors', tokens?.colors));
  for (const scheme of ['light', 'dark']) {
    for (const [slot, v] of named(`tokens.colors.${scheme}`, colors[scheme])) {
      if (text(`tokens.colors.${scheme}.${slot}`, v)) rows[scheme].push([`tokens.colors.${scheme}`, `--${slot}`, `tokens.colors.${scheme}.${slot}`, v]);
    }
  }
  if (tokens?.spacing !== undefined && tokens.spacing !== null && !Array.isArray(tokens.spacing)) not('tokens.spacing', 'a list of numbers', tokens.spacing);
  for (const [i, px] of (Array.isArray(tokens?.spacing) ? tokens.spacing : []).entries()) {
    if (number(`tokens.spacing[${i}]`, px)) rows.spacing.push(['tokens.spacing', spacingVarName(px), 'tokens.spacing', `${px}px`]);
  }
  for (const [slot, v] of named('tokens.radii', tokens?.radii)) {
    if (number(`tokens.radii.${slot}`, v)) rows.radii.push(['tokens.radii', `--radius-${slot}`, `tokens.radii.${slot}`, `${v}px`]);
  }
  for (const [role, spec] of named('tokens.typography', tokens?.typography)) {
    const at = `tokens.typography.${role}`;
    if (!isPlainObject(spec)) { not(at, 'an object with family, sizePx, weight and lineHeight', spec); continue; }
    const row = (prop, key, value) => rows.typography.push(['tokens.typography', `--font-${role}-${prop}`, `${at}.${key}`, value]);
    if (text(`${at}.family`, spec.family)) row('family', 'family', quoteFamily(spec.family));
    if (number(`${at}.sizePx`, spec.sizePx)) row('size', 'sizePx', `${spec.sizePx}px`);
    if (number(`${at}.weight`, spec.weight)) row('weight', 'weight', `${spec.weight}`);
    if (number(`${at}.lineHeight`, spec.lineHeight)) row('line-height', 'lineHeight', `${spec.lineHeight}`);
    if (spec.letterSpacingEm !== undefined && number(`${at}.letterSpacingEm`, spec.letterSpacingEm)) row('letter-spacing', 'letterSpacingEm', `${spec.letterSpacingEm}em`);
  }
  for (const [slot, v] of named('tokens.elevation', tokens?.elevation)) {
    if (text(`tokens.elevation.${slot}`, v)) rows.elevation.push(['tokens.elevation', `--shadow-${slot}`, `tokens.elevation.${slot}`, v]);
  }
  return { rows, wrong };
}

function emitTokensCss(tokens, lockName, capturedAt, lockRef) {
  const out = [];
  out.push(`/* tokens.css — ${derivedFrom(lockRef, lockName, capturedAt)}`);
  out.push(' * by scripts/capture-figma.mjs. HAND-EDITING BANNED (CONTRACT.md): edit the lock');
  out.push(' * (or re-capture), then re-derive. */');
  out.push(':root {');
  const { rows } = tokenRows(tokens);
  const family = (title, list) => {
    if (list.length === 0) return;
    out.push(`  /* ${title} */`);
    for (const [, prop, , value] of list) out.push(`  ${prop}: ${value};`);
  };
  family('colors — light (semantic slots)', rows.light);
  family('spacing scale (suffix = px/4 on the 4pt grid, else raw px)', rows.spacing);
  family('radii', rows.radii);
  family('typography roles', rows.typography);
  family('elevation', rows.elevation);
  const { declared, durations, easings } = motionEntries(tokens);
  if (durations.length > 0 || easings.length > 0) {
    out.push('  /* motion */');
    for (const [name, ms] of durations) out.push(`  --motion-${name}: ${ms}ms;`);
    for (const [name, v] of easings) out.push(`  --motion-ease-${name}: ${v};`);
  } else if (declared) {
    out.push('  /* no usable tokens.motion entries in the lock — --motion-* variables omitted; raw-motion lint does not enforce until motion tokens exist */');
  } else {
    out.push('  /* no tokens.motion in the lock — --motion-* variables omitted; raw-motion lint does not enforce until motion tokens exist */');
  }
  const devices = deviceEntries(tokens);
  if (devices.declared) {
    out.push('  /* devices (tokens.devices): the finish and the ground as colour slots, the rest tilt, the zoom ceiling */');
    for (const [prop, slot] of devices.colours) out.push(`  --device-${prop}: var(--${slot});`);
    for (const [prop, v] of devices.values) out.push(`  --device-${prop}: ${v};`);
  }
  const scales = scaleEntries(tokens);
  if (scales.opacity.length > 0) {
    out.push('  /* opacity scale (suffix = percent) */');
    for (const [k, v] of scales.opacity) out.push(`  --opacity-${k}: ${v};`);
  }
  if (scales.blur.length > 0) {
    out.push('  /* blur scale (suffix = px) */');
    for (const [k, v] of scales.blur) out.push(`  --blur-${k}: ${v}px;`);
  }
  if (scales.zIndex.length > 0) {
    out.push('  /* layers (tokens.zIndex) */');
    for (const [k, v] of scales.zIndex) out.push(`  --z-${k}: ${v};`);
  }
  if (scales.breakpoints.length > 0) {
    out.push('  /* breakpoints, for script and for calc(): a media query cannot read a custom property, so @media states the px itself */');
    for (const [k, v] of scales.breakpoints) out.push(`  --breakpoint-${k}: ${v}px;`);
  }
  out.push('}');
  if (rows.dark.length > 0) {
    out.push('');
    out.push('[data-theme="dark"] {');
    for (const [, prop, , value] of rows.dark) out.push(`  ${prop}: ${value};`);
    out.push('}');
  } else {
    out.push('');
    out.push('/* no dark-scheme colors in the lock — [data-theme="dark"] block omitted */');
  }
  return out.join('\n') + '\n';
}

function emitTailwindTokens(tokens, lockName, capturedAt, lockRef) {
  const light = tokens.colors?.light ?? {};
  const dark = tokens.colors?.dark ?? {};
  const colorSlots = [...Object.keys(light), ...Object.keys(dark).filter((k) => !(k in light))];
  const tw = {
    colors: Object.fromEntries(colorSlots.map((s) => [s, `var(--${s})`])),
    spacing: Object.fromEntries((tokens.spacing ?? []).map((px) => [spacingTwKey(px), `var(${spacingVarName(px)})`])),
    borderRadius: Object.fromEntries(Object.keys(tokens.radii ?? {}).map((k) => [k, `var(--radius-${k})`])),
    fontFamily: Object.fromEntries(Object.keys(tokens.typography ?? {}).map((r) => [r, [`var(--font-${r}-family)`]])),
  };
  // Only when present, so a lock without tokens.motion emits the same file as before. Like every
  // other key here the value reads the CSS variable tokens.css declares, so a Tailwind utility and
  // a hand-written var(--motion-<name>) cannot drift from one another.
  const { durations, easings } = motionEntries(tokens);
  if (durations.length > 0) tw.transitionDuration = Object.fromEntries(durations.map(([n]) => [n, `var(--motion-${n})`]));
  if (easings.length > 0) tw.transitionTimingFunction = Object.fromEntries(easings.map(([n]) => [n, `var(--motion-ease-${n})`]));
  // The four optional scales, again only when present. screens carries the px itself: a media
  // query cannot read a custom property.
  const scales = scaleEntries(tokens);
  if (scales.opacity.length > 0) tw.opacity = Object.fromEntries(scales.opacity.map(([k]) => [k, `var(--opacity-${k})`]));
  if (scales.blur.length > 0) tw.blur = Object.fromEntries(scales.blur.map(([k]) => [k, `var(--blur-${k})`]));
  if (scales.zIndex.length > 0) tw.zIndex = Object.fromEntries(scales.zIndex.map(([k]) => [k, `var(--z-${k})`]));
  if (scales.breakpoints.length > 0) tw.screens = Object.fromEntries(scales.breakpoints.map(([k, v]) => [k, `${v}px`]));
  return [
    `/* tailwind.tokens.cjs — ${derivedFrom(lockRef, lockName, capturedAt)}`,
    ' * by scripts/capture-figma.mjs. HAND-EDITING BANNED (CONTRACT.md): edit the lock',
    ' * (or re-capture), then re-derive. Spread into tailwind.config theme.extend. */',
    '"use strict";',
    `module.exports = ${JSON.stringify(tw, null, 2)};`,
    '',
  ].join('\n');
}

// tokens.dtcg.json — W3C Design Tokens Community Group JSON (the portable interchange form).
// Families that map cleanly get an explicit $type; ones DTCG has no faithful type for (raw CSS
// box-shadow strings, non-cubic-bezier easings) carry $value + $description and no invented $type.
function emitDtcg(tokens, lockName, capturedAt, lockRef) {
  const dim = (px) => ({ $type: 'dimension', $value: `${px}px` });
  const out = {
    $description: `${derivedFrom(lockRef, lockName, capturedAt)} by scripts/capture-figma.mjs. HAND-EDITING BANNED (CONTRACT.md §Provenance): edit the lock (or re-capture), then re-derive.`,
  };

  const light = tokens.colors?.light ?? {};
  const dark = tokens.colors?.dark ?? {};
  if (Object.keys(light).length || Object.keys(dark).length) {
    out.color = { $type: 'color' };
    if (Object.keys(light).length) {
      out.color.light = Object.fromEntries(Object.entries(light).map(([s, v]) => [s, { $value: v }]));
    }
    if (Object.keys(dark).length) {
      out.color.dark = Object.fromEntries(Object.entries(dark).map(([s, v]) => [s, { $value: v }]));
    }
  }

  if (Array.isArray(tokens.spacing) && tokens.spacing.length) {
    out.spacing = { $type: 'dimension' };
    for (const px of tokens.spacing) out.spacing[spacingTwKey(px)] = { $value: `${px}px` };
  }

  if (tokens.radii && Object.keys(tokens.radii).length) {
    out.radius = { $type: 'dimension' };
    for (const [role, px] of Object.entries(tokens.radii)) out.radius[role] = { $value: `${px}px` };
  }

  if (tokens.typography && Object.keys(tokens.typography).length) {
    out.typography = { $type: 'typography' };
    for (const [role, spec] of Object.entries(tokens.typography)) {
      const v = {
        fontFamily: spec.family,
        fontSize: `${spec.sizePx}px`,
        fontWeight: spec.weight,
        lineHeight: spec.lineHeight,
      };
      if (typeof spec.letterSpacingEm === 'number') v.letterSpacing = `${spec.letterSpacingEm}em`;
      out.typography[role] = { $value: v };
    }
  }

  if (tokens.elevation && Object.keys(tokens.elevation).length) {
    // DTCG's shadow type wants a structured object; our locks hold exact CSS box-shadow strings
    // (often multi-layer). Emitting them verbatim is honest; inventing a parse would not be.
    out.elevation = { $description: 'Raw CSS box-shadow strings (untyped: not losslessly expressible as DTCG shadow objects).' };
    for (const [level, css] of Object.entries(tokens.elevation)) out.elevation[level] = { $value: css };
  }

  const durations = tokens.motion?.durationsMs ?? {};
  const easings = tokens.motion?.easings ?? {};
  if (Object.keys(durations).length || Object.keys(easings).length) {
    out.motion = {};
    if (Object.keys(durations).length) {
      out.motion.duration = { $type: 'duration' };
      for (const [k, ms] of Object.entries(durations)) out.motion.duration[k] = { $value: `${ms}ms` };
    }
    if (Object.keys(easings).length) {
      out.motion.easing = {};
      for (const [k, css] of Object.entries(easings)) {
        const m = /^cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)$/.exec(String(css).trim());
        out.motion.easing[k] = m
          ? { $type: 'cubicBezier', $value: [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])] }
          : { $value: css, $description: 'CSS timing-function keyword (not a cubic-bezier quadruple).' };
      }
    }
  }

  const devices = deviceEntries(tokens);
  if (devices.declared) {
    // colour roles as DTCG aliases to the light slots; the tilt is degrees, which DTCG's dimension
    // type does not carry, so it stays an untyped number with its unit in the description
    out.devices = { $description: 'How screens are presented on devices (runtime/motion/devices.css).' };
    for (const [prop, slot] of devices.colours) out.devices[prop] = { $type: 'color', $value: `{color.light.${slot}}` };
    for (const [prop, v] of devices.values) {
      if (prop === 'tilt') out.devices.tilt = { $value: parseFloat(v), $description: 'degrees about the vertical axis' };
      else if (prop === 'zoom-max') out.devices.zoomMax = { $type: 'number', $value: Number(v) };
      else if (prop === 'ground-path' && typeof tokens.devices.ground?.path === 'string') out.devices.groundPath = { $value: tokens.devices.ground.path.trim(), $description: 'SVG path data in a 0..1 box' };
    }
    if (Array.isArray(tokens.devices.kinds)) out.devices.kinds = { $value: tokens.devices.kinds };
  }

  const scales = scaleEntries(tokens);
  const group = (type, entries, value) => Object.assign({ $type: type }, Object.fromEntries(entries.map(([k, v]) => [k, { $value: value(v) }])));
  if (scales.opacity.length) out.opacity = group('number', scales.opacity, (v) => v);
  if (scales.blur.length) out.blur = group('dimension', scales.blur, (v) => `${v}px`);
  if (scales.zIndex.length) out.zIndex = group('number', scales.zIndex, (v) => v);
  if (scales.breakpoints.length) out.breakpoint = group('dimension', scales.breakpoints, (v) => `${v}px`);
  return JSON.stringify(out, null, 2) + '\n';
}

const sha256 = (buf) => 'sha256:' + createHash('sha256').update(buf).digest('hex');

// tokens.css holds colours, shadows, font families and the numbers of a lock as they stand, and
// other scripts inline that file into a page's <style>. What in a value could carry it out of its
// declaration: the end of a declaration or a rule (; }), a block or a comment that opens ({ /*),
// an escape of what follows (\), markup (< >, which is how </style> starts), a line break or a
// control character, a string or a bracket left open. Returns what was found, or null.
function cssBreakout(v) {
  const bad = /[\x00-\x1f\x7f]|[;{}<>\\]|\/\*/.exec(v);
  if (bad) return bad[0] < ' ' || bad[0] === '\x7f' ? 'a control character or a line break' : `${JSON.stringify(bad[0])}`;
  let quote = null;
  const open = [];
  for (const ch of v) {
    if (quote) { if (ch === quote) quote = null; }
    else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') open.push(ch === '(' ? ')' : ']');
    else if ((ch === ')' || ch === ']') && open.pop() !== ch) return `a "${ch}" that closes nothing`;
  }
  return quote ? 'a string that is never closed' : open.length > 0 ? 'a bracket that is never closed' : null;
}
const kindOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'a list' : typeof v === 'object' ? 'an object' : typeof v === 'string' ? 'a string' : typeof v === 'number' ? 'a number' : String(v));
const NOT_WRITTEN = 'nothing was written; correct it in the capture or in the lock';
// Why this lock's token families cannot be written into tokens.css, or null: a family or a value
// of the wrong shape, or a property or a value that would break out of its declaration.
function tokenBreakout(tokens) {
  const { rows, wrong } = tokenRows(tokens);
  if (wrong) return `${wrong[0]} is ${kindOf(wrong[2])} where a lock holds ${wrong[1]} — ${NOT_WRITTEN}`;
  for (const [nameAt, prop, valueAt, value] of Object.values(rows).flat()) {
    const what = cssBreakout(prop) ? [nameAt, cssBreakout(prop)] : cssBreakout(value) ? [valueAt, cssBreakout(value)] : null;
    if (what) return `${what[0]} holds ${what[1]}, which would let it break out of its declaration in tokens.css — ${NOT_WRITTEN}`;
  }
  return null;
}
// tokens.css and tailwind.tokens.cjs open with a comment that holds derivedFrom(): a comment end
// there is CSS in the one and JavaScript in the other, and a "<" is how a style end tag starts.
function commentBreakout(lockRef, name, capturedAt) {
  for (const [what, text] of [['the path of the lock', lockRef], ['the name of the lock', name], ['the capture date of the lock', capturedAt]]) {
    if (typeof text !== 'string') { if (text === undefined && what.includes('date')) continue; return `${what} is ${kindOf(text)} where a lock holds a string — ${NOT_WRITTEN}`; }
    const bad = /\*\/|<|[\x00-\x1f\x7f\u2028\u2029]/.exec(text);
    if (bad) return `${what} holds ${bad[0] === '*/' || bad[0] === '<' ? JSON.stringify(bad[0]) : 'a control character or a line break'}, which would let it break out of the comment at the top of tokens.css and tailwind.tokens.cjs — ${NOT_WRITTEN}`;
  }
  return null;
}
// scripts/build-component-fixture.mjs writes an @font-face rule from every entry of the lock's
// fonts into the style element that holds tokens.css: the family in quotes, each file in a url()
// string, each weight as it stands. Refused here, where the lock is written, in the form they take there.
function fontBreakout(fonts) {
  if (fonts === undefined || fonts === null) return null;
  const shape = (at, v, want) => `${at} is ${kindOf(v)} where a lock holds ${want} — ${NOT_WRITTEN}`;
  const out = (at, what) => `${at} holds ${what}, which would let it break out of the @font-face rule a fixture page writes from it — ${NOT_WRITTEN}`;
  if (!Array.isArray(fonts)) return shape('fonts', fonts, 'a list');
  for (const [i, font] of fonts.entries()) {
    const at = `fonts[${i}]`;
    if (!isPlainObject(font)) return shape(at, font, 'an object with family, files and fontChecks');
    if (typeof font.family !== 'string') return shape(`${at}.family`, font.family, 'a string');
    if (cssBreakout(`"${font.family}"`)) return out(`${at}.family`, cssBreakout(`"${font.family}"`));
    for (const key of ['files', 'weights']) if (font[key] !== undefined && font[key] !== null && !Array.isArray(font[key])) return shape(`${at}.${key}`, font[key], 'a list');
    for (const [k, file] of (font.files ?? []).entries()) {
      if (typeof file !== 'string') return shape(`${at}.files[${k}]`, file, 'a string');
      if (cssBreakout(`url("../${file}")`)) return out(`${at}.files[${k}]`, cssBreakout(`url("../${file}")`));
    }
    for (const [k, weight] of (font.weights ?? []).entries()) {
      if (typeof weight !== 'number' || !Number.isFinite(weight)) return shape(`${at}.weights[${k}]`, weight, 'a number');
    }
  }
  return null;
}

// Emit all three derived artifacts from a final lock and return the provenance receipt.
// Single source of truth for both the capture path and --derive (CONTRACT.md §Provenance).
// The one place the derived files are written, so the one place a lock is refused: before any write.
function deriveAssets(lock, outPath, assetsDir) {
  const lockRef = path.relative(assetsDir, outPath) || path.basename(outPath);
  const name = lock.meta.name;
  const at = lock.meta.capturedAt;
  const refused = tokenBreakout(lock.tokens) ?? commentBreakout(lockRef, name, at) ?? fontBreakout(lock.fonts);
  if (refused) fail(refused);
  mkdirSync(assetsDir, { recursive: true });
  const files = {
    'tokens.css': emitTokensCss(lock.tokens, name, at, lockRef),
    'tailwind.tokens.cjs': emitTailwindTokens(lock.tokens, name, at, lockRef),
    'tokens.dtcg.json': emitDtcg(lock.tokens, name, at, lockRef),
  };
  const lockDir = path.dirname(outPath);
  const artifacts = {};
  const written = [];
  for (const [base, content] of Object.entries(files)) {
    const abs = path.join(assetsDir, base);
    writeFileSync(abs, content);
    written.push(abs);
    artifacts[path.relative(lockDir, abs)] = sha256(content);
  }
  return {
    written,
    provenance: {
      generatedAt: new Date().toISOString(),
      lockTokensHash: sha256(JSON.stringify(lock.tokens)),
      artifacts,
    },
  };
}

// --- main ---------------------------------------------------------------

function parseArgs(argv) {
  const args = { merge: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { console.log(HELP); process.exit(0); }
    else if (a === '--input') args.input = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--lock') args.lockAlias = argv[++i];
    else if (a === '--merge') args.merge = true;
    else if (a === '--derive') args.derive = true;
    else fail(`unknown flag "${a}" — run with --help for usage`);
  }
  if (args.lockAlias) {
    if (args.out && path.resolve(args.out) !== path.resolve(args.lockAlias)) fail('--out and --lock (alias) point at different paths — pass one');
    args.out = args.out ?? args.lockAlias;
  }
  if (args.derive) {
    if (!args.out) fail('--derive needs --lock <design-lock.json> (the existing lock to re-derive from)');
    if (args.input) fail('--derive re-emits from an existing lock — drop --input (no capture bundle needed)');
    if (args.merge) fail('--derive and --merge are mutually exclusive');
    return args;
  }
  if (!args.input) fail('--input <capture.json> is required');
  if (!args.out) fail('--out <design-lock.json> is required (or --lock as an alias)');
  return args;
}

const args = parseArgs(process.argv.slice(2));
const outPath = path.resolve(args.out);
const assetsDir = path.join(path.dirname(outPath), 'assets');

// --derive: re-emit derived artifacts + provenance receipt from an existing lock (CONTRACT.md
// §Provenance). No capture bundle involved; the lock's tokens are the only input.
if (args.derive) {
  if (!existsSync(outPath)) fail(`no lock at ${outPath} — --derive re-emits from an EXISTING lock`);
  let dLock;
  try { dLock = JSON.parse(readFileSync(outPath, 'utf8')); }
  catch (e) { fail(`could not parse ${outPath}: ${e.message}`); }
  if (!dLock?.tokens || !dLock?.meta?.name) fail(`${outPath} has no meta.name/tokens — not a design lock`);
  const { written, provenance } = deriveAssets(dLock, outPath, assetsDir);
  // --derive also fingerprints the capture-referenced binary assets (font files, reference
  // images) into the same receipt, so the provenance gate detects tampering there too.
  // Only files that exist are hashed; absent ones are skipped silently (they may not be
  // bundled yet — render.mjs owns that failure mode, not provenance).
  const lockDir = path.dirname(outPath);
  const referenced = [];
  for (const font of Array.isArray(dLock.fonts) ? dLock.fonts : []) {
    for (const f of Array.isArray(font?.files) ? font.files : []) {
      if (typeof f === 'string' && f) referenced.push(f);
    }
  }
  for (const screen of Array.isArray(dLock.screens) ? dLock.screens : []) {
    if (typeof screen?.referenceImage === 'string' && screen.referenceImage) referenced.push(screen.referenceImage);
  }
  let hashedRefs = 0;
  for (const ref of referenced) {
    if (/^(https?|file):\/\//i.test(ref)) continue; // only lock-relative local paths are hashable
    const abs = path.resolve(lockDir, ref);
    if (!existsSync(abs)) continue;
    provenance.artifacts[path.relative(lockDir, abs)] = sha256(readFileSync(abs));
    hashedRefs++;
  }
  dLock.meta.provenance = provenance;
  writeFileSync(outPath, JSON.stringify(dLock, null, 2) + '\n');
  console.log('capture-figma --derive · re-emitted token assets + provenance receipt');
  console.log(`  lock:    ${outPath} (meta.provenance updated)`);
  for (const w of written) console.log(`  assets:  ${w}`);
  console.log(`  hashed:  ${hashedRefs} referenced asset(s) (fonts[].files, screens[].referenceImage) into meta.provenance.artifacts`);
  console.log(`  tokens hash: ${provenance.lockTokensHash}`);
  for (const w of [...deviceEntries(dLock.tokens).warnings, ...scaleEntries(dLock.tokens).warnings]) console.warn(`  warning: ${w}`);
  process.exit(0);
}

const inputPath = path.resolve(args.input);

const warnings = [];
const warn = (msg) => warnings.push(msg);

// read + validate the capture bundle
if (!existsSync(inputPath)) fail(`capture bundle not found: ${inputPath}`);
let capture;
try {
  capture = JSON.parse(readFileSync(inputPath, 'utf8'));
} catch (err) {
  fail(`could not parse ${inputPath}: ${err.message}`);
}
if (!isPlainObject(capture)) fail('capture.json must be a JSON object');
if (!isPlainObject(capture.variableDefs)) fail('capture.json needs "variableDefs" as an object of { name: value } (see --help)');
const captureScreens = capture.screens ?? [];
const captureMetadata = capture.metadata ?? [];
if (!Array.isArray(captureScreens)) fail('"screens" must be an array of lock-shaped screen objects');
if (!Array.isArray(captureMetadata)) fail('"metadata" must be an array');
for (const s of captureScreens) {
  if (!isPlainObject(s) || typeof s.id !== 'string' || !s.id) fail('every screens[] entry needs a string "id"');
}

// derive tokens + enrich screens (deep-copied so the input stays untouched on disk semantics)
if (capture.letterSpacingUnit !== undefined && !['percent', 'px'].includes(capture.letterSpacingUnit)) {
  fail(`"letterSpacingUnit" must be "percent" or "px" (got ${JSON.stringify(capture.letterSpacingUnit)})`);
}
if (capture.variableScopes !== undefined) {
  const bad = !isPlainObject(capture.variableScopes)
    || Object.values(capture.variableScopes).some((v) => !Array.isArray(v) || v.some((sc) => typeof sc !== 'string'));
  if (bad) fail('"variableScopes" must be an object of { "<variableDefs key>": ["SCOPE", …] } (see --help)');
}
const { tokens, unmapped, ambiguousLetterSpacing, scopeRouted, scopeDisagreements } =
  deriveTokens(capture.variableDefs, warn, capture.letterSpacingUnit, capture.variableScopes ?? {});
if (ambiguousLetterSpacing.length > 0) {
  const rows = ambiguousLetterSpacing.map(({ name, value, sizePx }) =>
    `  "${name}": letterSpacing ${value} at ${sizePx}px → ${Math.round((value / 100) * 1e6) / 1e6}em if percent, ` +
    `${Math.round((value / sizePx) * 10000) / 10000}em if px`);
  fail(`Font(...) letterSpacing has no unit for ${ambiguousLetterSpacing.length} role(s): Figma's MCP drops it, and the two ` +
    `readings differ by a factor of size/100.\n${rows.join('\n')}\n` +
    'Check one text style\'s letter-spacing unit in Figma, then set "letterSpacingUnit": "percent" or "px" in capture.json ' +
    '(or write the unit inline, e.g. letterSpacing: -0.5%)');
}
// fonts: an explicit capture.fonts wins; otherwise derive from the typography roles
// (families + weights + representative fontChecks — files[] left for the user to fill).
const effectiveFonts = (Array.isArray(capture.fonts) && capture.fonts.length > 0)
  ? capture.fonts
  : deriveFonts(tokens.typography ?? {}, warn);
const newScreens = structuredClone(captureScreens);
const filledRects = enrichScreens(newScreens, captureMetadata, warn);

const lockExists = existsSync(outPath);
let lock;
let mergeStats = null;

if (!args.merge) {
  if (lockExists) {
    fail(`lock already exists at ${outPath} — refusing to overwrite; pass --merge to deep-merge (screens[] and caps are never overwritten)`);
  }
  if (typeof capture.chromiumBuild !== 'string') {
    warn(`capture has no "chromiumBuild" — defaulted to "${DEFAULT_CHROMIUM_BUILD}"; confirm with scripts/setup-check.mjs (build mismatch invalidates noise-floor calibration)`);
  }
  if (effectiveFonts.length === 0) {
    warn('capture has no "fonts" and none derivable from typography — emitted fonts: []; bundle woff2 files + fontChecks before rendering (render.mjs exits 4 on font parity failure)');
  }
  lock = {
    meta: {
      name: typeof capture.name === 'string' ? capture.name : 'captured-system',
      ...(typeof capture.figmaProject === 'string' ? { figmaProject: capture.figmaProject } : {}),
      ...(Array.isArray(capture.figmaFiles) ? { figmaFiles: capture.figmaFiles } : {}),
      capturedAt: typeof capture.capturedAt === 'string' ? capture.capturedAt : todayISO(),
      chromiumBuild: typeof capture.chromiumBuild === 'string' ? capture.chromiumBuild : DEFAULT_CHROMIUM_BUILD,
    },
    tokens,
    componentMap: {},
    fonts: effectiveFonts,
    screens: newScreens,
    caps: structuredClone(CONTRACT_DEFAULT_CAPS),
  };
} else {
  if (!lockExists) fail(`--merge given but no existing lock at ${outPath} — drop --merge for a fresh emission`);
  let existing;
  try {
    existing = JSON.parse(readFileSync(outPath, 'utf8'));
  } catch (err) {
    fail(`could not parse existing lock ${outPath}: ${err.message}`);
  }
  if (!isPlainObject(existing)) fail(`existing lock ${outPath} is not a JSON object`);

  // Patch carries ONLY what the capture explicitly provides (no defaults over existing values).
  const patchMeta = {};
  if (typeof capture.name === 'string') patchMeta.name = capture.name;
  if (typeof capture.figmaProject === 'string') patchMeta.figmaProject = capture.figmaProject;
  if (Array.isArray(capture.figmaFiles)) patchMeta.figmaFiles = capture.figmaFiles;
  if (typeof capture.chromiumBuild === 'string') patchMeta.chromiumBuild = capture.chromiumBuild;
  patchMeta.capturedAt = typeof capture.capturedAt === 'string' ? capture.capturedAt : todayISO();
  const patch = { meta: patchMeta, tokens };
  if (effectiveFonts.length > 0) patch.fonts = effectiveFonts;

  lock = deepMerge(existing, patch);

  // HARD GUARANTEE: existing screens[] and caps are never overwritten.
  const existingScreens = Array.isArray(existing.screens) ? existing.screens : [];
  const existingIds = new Set(existingScreens.map((s) => s?.id));
  const appended = newScreens.filter((s) => !existingIds.has(s.id));
  for (const s of newScreens) {
    if (existingIds.has(s.id)) warn(`screen "${s.id}" already in the lock — existing entry kept untouched (--merge never overwrites screens[]); remove it from the lock first to take the captured version`);
  }
  lock.screens = [...existingScreens, ...appended];
  if ('caps' in existing) lock.caps = existing.caps;
  else { lock.caps = structuredClone(CONTRACT_DEFAULT_CAPS); warn('existing lock had no caps — added the contract defaults (this is an addition, not an overwrite)'); }
  if (!Array.isArray(lock.fonts)) lock.fonts = [];
  mergeStats = { kept: existingScreens.length, appended: appended.length };
}

// write the lock + derived assets (assets are ALWAYS regenerated from the final lock)
// Emit derived assets first, then stamp the receipt into the lock and write it ONCE — so the
// artifact hashes and the lock that records them are always the same generation.
const derived = deriveAssets(lock, outPath, assetsDir);
lock.meta.provenance = derived.provenance;
writeFileSync(outPath, JSON.stringify(lock, null, 2) + '\n');

// --- report -------------------------------------------------------------
const t = lock.tokens;
console.log('capture-figma · derived design-lock + token assets');
console.log(`  lock:    ${outPath} (${mergeStats ? 'merged into existing' : 'fresh'})`);
console.log(
  `  tokens:  colors ${Object.keys(t.colors?.light ?? {}).length} light / ${Object.keys(t.colors?.dark ?? {}).length} dark` +
  ` · spacing ${t.spacing?.length ?? 0} · radii ${Object.keys(t.radii ?? {}).length}` +
  ` · typography ${Object.keys(t.typography ?? {}).length} role(s) · elevation ${Object.keys(t.elevation ?? {}).length}`,
);
console.log(
  mergeStats
    ? `  screens: ${lock.screens.length} total (${mergeStats.kept} kept untouched, ${mergeStats.appended} appended) · ${filledRects} figId rect(s) filled from metadata`
    : `  screens: ${lock.screens.length} written · ${filledRects} figId rect(s) filled from metadata`,
);
derived.written.forEach((p, i) => console.log(`  ${i === 0 ? 'assets: ' : '        '} ${p}`));
console.log(`  tokens hash: ${derived.provenance.lockTokensHash}`);
for (const w of [...deviceEntries(lock.tokens).warnings, ...scaleEntries(lock.tokens).warnings]) warn(w);
if (unmapped > 0) console.log(`  unmapped variableDefs entries: ${unmapped} (see warnings)`);
if (scopeRouted > 0 || scopeDisagreements > 0) console.log(`  scopes:  ${scopeRouted} routed by declared scope · ${scopeDisagreements} name/scope disagreement(s) (see warnings)`);
if (warnings.length > 0) {
  console.log(`  warnings: ${warnings.length}`);
  for (const w of warnings) console.log(`  [warn] ${w}`);
}
process.exit(0);
