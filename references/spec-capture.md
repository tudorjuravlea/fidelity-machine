# Spec capture — producing design-lock.json

The lock is the SSOT: every script and every generation pass reads `design-lock.json`
(schema: `../design-lock.schema.json`) and nothing else. This file is the flow that
produces it. Shared rules, exit codes, path resolution: `../CONTRACT.md`.

## Blocking gate — no lock, no generation

No `design-lock.json` covering the requested screens → STOP. Do not generate "meanwhile",
do not sketch "a first pass from memory". Run this capture flow, write the lock, reload
it, then resume the original request as a blocker — capture first, resume after, same
session, fresh lock in context.

Never silently overwrite an existing lock. Adding screens/tokens to a project that already
has one requires `--merge`; without it `capture-figma.mjs` refuses (exit 2, setup/usage).
Hand-editing derived outputs (`assets/tokens.css`, `assets/tailwind.tokens.cjs`) is
banned everywhere: edit the lock, re-derive.

## Route

- Figma MCP reachable → full capture (below). Screens enter as mode A/B1.
- Figma MCP with `use_figma` → the same, with the token sheet read through the Plugin API
  (`runtime/figma/inventory.js`, below) instead of the summary tool, so units, modes and scopes
  arrive measured.
- Reference images only → fallback B2 (bottom). No geometry gate; human review mandatory.

## Figma auth prerequisite

- The Figma MCP needs an authenticated session. On auth errors: have the user run `/mcp`,
  complete the Figma OAuth there, then retry. A non-interactive session cannot self-auth.
- Demand node-specific design links: `figma.com/design/<fileKey>/<name>?node-id=<n>-<n>`.
  Each link yields `fileKey` + node id — the only inputs the MCP tools consume.
- A project URL is insufficient: it names a container of files, identifies zero nodes, and
  no MCP tool accepts it. Record it as `meta.figmaProject` (provenance only). Every source
  actually captured goes in `meta.figmaFiles[] {fileKey, nodeIds, role}`.
- Collect links per role: variables/tokens frame → `role:"tokens"`; component sheet
  frames → `"components"`; each target screen frame → `"screens"`.

## Capture preflight — four checks, then a status block, before any value is read

A capture that discovers thirty minutes in that the library never loaded has already written
values from the wrong file. Run these before the first token is read, stop on the first red, and
print the block; the per-system skill keeps it with the capture notes.

1. **Session.** `whoami` returns a user and a plan. Anything else: `/mcp`, re-authenticate, retry.
2. **File.** `get_metadata` on the first node link returns the file name and its pages. A project
   URL fails here by design (above).
3. **Libraries.** `get_libraries` for the file key. Record every subscribed library as a row
   (name, key) in the capture notes: a consumer file shows a library's tokens only through its
   instances, so each library row is a second file key to capture from, with `role:"tokens"`.
   Zero rows in a file that is plainly a consumer is the first finding, not a pass.
4. **Inventory.** `runtime/figma/inventory.js` through `use_figma` (next section), or
   `get_variable_defs` on a wide frame when `use_figma` is not available. Counts of collections,
   variables, text, paint and effect styles, and every note the script returns.

```
session     — <user> · <plan>
file        — <name> · <n> pages · <n> node links in <n> roles
libraries   — <n> subscribed: <names>, or "none (local system)"
inventory   — <n> variables in <n> collections (modes: …) · <n> text · <n> paint · <n> effect
notes       — <n>: <the script's notes, one per line>
```

Adapted from the preflight in claude2figma (Sen Lin, MIT; `../NOTICE`), which runs the same four
checks before an agent writes into Figma; here they run before it reads out of it.

## Plugin-API inventory, through `use_figma`

`get_variable_defs` returns composite strings: a text style's `letterSpacing` arrives without
its unit (the field note below), theme modes are folded into names, and a variable's declared
`scopes` are absent. The Plugin API carries all three, and `use_figma` runs plain JavaScript in
that API. `runtime/figma/inventory.js` (contract: `../runtime/figma/README.md`) reads the file's
collections, variables, text, paint and effect styles and returns a `capture.json` fragment:

- `variableDefs`, in the shape capture-figma already maps: colours once per mode as
  `<Mode name>/<variable name>` (hex, 8-digit under an opacity), numbers and strings once for
  the collection's default mode (`NUMBER_MODE` picks another), each text style as a
  `Font(...)` composite with `lineHeight` and `letterSpacing` units inline (`28px`, `-0.5%`), a
  colour per single-solid paint style, an `Effect(...)` chain per drop-shadow style.
- `variableScopes`, the same keys → the author's declared scopes. capture-figma routes a
  number no name family claims by them (`CORNER_RADIUS` → radii, `GAP` → spacing) and warns
  when a name's family and its scopes disagree; the name still wins the routing, and the warning
  is a capture question to settle, not a defect to fix in the script.
- `libraries`, `collections`, `counts`, `notes`. Everything the sandbox cannot express is a
  note (a gradient paint style, an `AUTO` line height, a boolean) and is never guessed.

Paste the whole file; set no option on the first run. Then `capture.json` takes `variableDefs`
and `variableScopes` as returned, the notes go to the capture notes, and
`runtime/figma/components.js`, one page per call, seeds `components/INDEX.md` with every set
and solo component by node id. `get_design_context` on the instances still supplies anatomy;
the inventory supplies the sheet.

What it cannot see: the Plugin API's local calls return this file's variables and styles only.
In a consumer file the library's tokens live in the library file; `inventory.js` names the
subscribed library collections under `libraries[]` and says so. Capture them from the library
file's own key (preflight check 3). Values from a page's frames via `get_variable_defs` remain
the right instrument for one question the inventory does not answer: which of the sheet a given
screen actually consumes.

## Binding census of the masters

Before trusting the sheet as the mold, measure how much of the system it says.
`runtime/figma/binding-census.js`, run on the component page (one page per call), judges every
node under the masters: text style bound or not, fill and stroke bound to a style or a variable
or raw, effect style, padding, gap and corner radius bound or raw. It returns the totals per
class, the raw hexes with their counts, the raw paddings, gaps and radii with theirs, and the
forty nodes with the most raw properties.

- A raw share is a number for the capture notes, in place of "often". It decides how much of
  the lock comes from `get_design_context` per component rather than from the variable sheet.
- `rawNumbers` is the spacing and radius scale the masters really use; harvest it into
  `tokens.spacing` and `tokens.radii` (the field note below said this was expected; now it is
  counted).
- A `rawColours` hex near a variable's value and not equal to it is a swatch-versus-implementation
  candidate (§Field notes, source lifecycle): keep both, record which generation uses as a
  `decisions[]` entry, never average.
- The census judges binding, not correctness: a raw value can be right and a bound one wrong. It
  is a map of where the sheet is silent, so the capture knows where to look.

The per-property checks are the post-write audit from claude2figma (Sen Lin, MIT; `../NOTICE`),
turned from a verdict on the agent's own nodes into a census of the design system's masters.

## Figma REST fallback, when the MCP seat quota is gone

When the Figma MCP is unreachable for lack of a seat rather than for lack of auth,
maintainers fall back to the Figma REST API with a personal access token. On the first
`429`, read the response headers before doing anything else: `Retry-After` gives the wait
in seconds and `x-figma-rate-limit-type` names which limit tripped. MEASURED 2026-09-02: a
plan-tier cap returned `429` with `retry-after: 331775` (about 3.8 days) and
`x-figma-rate-limit-type: low`, while `/v1/me` kept returning 200 the whole time. A 200 on
`/v1/me` proves only that the token is valid, not that the file endpoints are open; six
blind retries against a file endpoint over 100 minutes taught nothing that the first
`Retry-After` header did not already say. If the reported window is longer than the
session, stop: record the reopen time in the capture notes and stage the scripts to resume
capture then, rather than spending the session polling a cap that has not lifted.

Handle the token the same way regardless of which path triggered the fallback: read it only
inside a request header, for example `-H "X-Figma-Token: $(cat <token-file>)"`, with any
response body written to a file via `-o`, never echoed to the terminal or piped through a
pager. No token value, no file key, and no brand name belongs in a log, a report, or this
file.

## Tool calls per capture role

| Role | Call | Lock destination |
|---|---|---|
| tokens | `get_variable_defs` on the tokens/library node | `tokens.colors/spacing/radii/typography/elevation/motion` — exact values into semantic slots |
| geometry | `get_metadata` on each component/screen frame | frame original width/height → `captureWidth/captureHeight`; per-child rects → `screens[].figIds[].rect` (modes A/B1) |
| references | `get_screenshot` per frame at its original dims | PNG saved beside the lock (`reference/<screenId>.png`) → `screens[].referenceImage` |
| component map | `get_code_connect_map` probe on component nodes | `componentMap` entries if Code Connect exists; usually empty → Phase A bootstrap (`./mode-a.md`) |
| inventory | `use_figma` with `../runtime/figma/inventory.js` (paste the file) | `variableDefs` with units, modes and scopes + `variableScopes` → `capture.json` as returned; `libraries[]` → preflight check 3; `notes[]` → capture notes |
| registry | `use_figma` with `../runtime/figma/components.js`, one page per call | `components/INDEX.md` seeds (name → nodeId → spec file) and Phase-A targets |
| census | `use_figma` with `../runtime/figma/binding-census.js` on the component page | capture notes: raw share per class, the masters' real spacing and radius scale, swatch-vs-implementation candidates as `decisions[]` |

Hard rules while capturing:

- Provenance: `referenceImage` comes from Figma's renderer (`get_screenshot`) or a real
  branded capture — NEVER from our own Chromium render of our own generated output. That
  is the both-fell-back hole: render and reference share the same wrong font/layout and
  diff to zero. Sole exception: the calibration control screen `verify.mjs --calibrate`
  uses to measure `meta.noiseFloorPct`.
- Dimensions: the reference PNG must measure exactly `captureWidth·dpr × captureHeight·dpr`
  — render.mjs shoots at that size (`../CONTRACT.md`, determinism invariant 2). Take the
  frame's original size from `get_metadata`; export unscaled. A mismatch later is exit 3
  DIMENSION_MISMATCH, a lock config error to fix here — nothing ever resamples.
- Values are pasted, never paraphrased: hex stays hex, px stays px. Semantic color slot
  names only (`background`, `surface1`, `accent`, …) — components never see primitives.
- Fonts: bundle woff2 files beside the lock and fill `fonts[] {family, files, weights,
  fontChecks}`. `fontChecks` are literal `document.fonts.check()` strings (e.g.
  `700 26px "Helvetica Neue"`) render.mjs asserts before shooting — false → exit 4
  FONT_PARITY, never a screenshot of a fallback. If the brand font cannot be bundled,
  name the fallback in the lock and tell the user fidelity is capped by it.
- Per screen also record: `mode`, `colorScheme`, `stateContract` (the exact state the
  frame shows — logged-in? populated? — prevents state-mismatch false diffs),
  `maskedRegions[]` only for genuinely dynamic content (every rect carries a `reason`;
  total area ≤ `caps.maxMaskedAreaPct`), `locales`, and `passThreshold`/`tileCeiling` at
  or below `caps` — the lint refuses looser values (exit 1).

## Field notes — verified against a real enterprise system (a production banking mobile DS, 2026-07-21)

Learned by actually capturing a production enterprise banking mobile system; these override any tidier
assumption above:

- **`get_variable_defs` fails on canvas/page nodes** with a misleading `"You currently have
  nothing selected"` error. Call it on a **component instance or frame** node instead — the
  per-node scope also keeps the sweep relevant. A wide frame (e.g. a Component Index) returns
  the union of everything its instances consume — the efficient way to sweep a system's tokens.
- **`get_metadata` on a canvas can exceed 150KB** — it lands in a tool-results file, not
  context. Mine it with a script (grep node names/ids), never read it linearly. Component
  *instances* on index/docs pages are fine inspection targets; masters live elsewhere.
- **Real variable names are theme-namespaced**: `{Light|Dark}/{Surface|Tint|Solid|Utility|Elevation|Hairline}/Role`
  plus `Theme/Typography/{Family|Size|Weight}/…` — not flat `color/light/background` names.
  capture-figma maps these (theme segment → scheme; rest → kebab slot) and derives **canonical
  aliases** (`background←surface-background`, `text1←tint-primary`, `accent←surface-accent`, …)
  so the 16-token canonical names and the contrast check keep working.
- **Composite values are real**: text styles arrive as `Font(family: …, size: Ref, weight: 500,
  lineHeight: 44, letterSpacing: -0.5)` and shadows as `Effect(type: DROP_SHADOW, …); Effect(…)`
  chains, with slash-path **references to other variables** — capture-figma resolves refs
  (≤4 hops), converts px lineHeight→ratio and letterSpacing→em, and emits CSS box-shadows.
  Empty-string values (unset gradient utilities) are skipped.
- **The composite drops the letter-spacing unit.** `letterSpacing: -0.5` may be −0.5 px or −0.5 %
  of the font size; Figma stores either, and the two readings differ by a factor of size/100
  (at 24px: −0.0208em versus −0.005em). MEASURED on a production banking system: every non-zero
  text-style letter-spacing was PERCENT. Read one text style's unit in Figma (plugin API:
  `style.letterSpacing.unit`, or the text panel) and set `"letterSpacingUnit"` in capture.json;
  capture-figma refuses a non-zero bare value without it (exit 2).
  With `use_figma` available this step disappears: `runtime/figma/inventory.js` reads the unit
  from each style and writes it inline (`letterSpacing: -0.5%`), which capture-figma takes over
  any bundle-level unit.
- **Illustration/ramp variables** (`light-theme/yellow/base/tone 03`) are reference data, not
  semantic tokens — filtered out, summarized in one warning.
- **Figma export artifacts to NEVER reproduce**: micro skews (`skew-x-[0.17deg]` on labels),
  Figma asset URLs (expire in ~7 days — download to `reference/` beside the lock immediately),
  and `data-node-id` attributes (ours is `data-fig-id` per CONTRACT). adherence-lint's
  `export-artifacts` section fails `data-node-id` and the asset hosts (`figma.com/api/mcp/asset/`,
  `figma-alpha-api.s3…`, `s3-alpha-sig.figma.com`); skews stay a review item.
- **Spacing/radius often are NOT variables** — real systems frequently hardcode them in
  component specs (e.g. `px-24 py-12 rounded-12` on Button). Harvest them from
  `get_design_context` per component into `tokens.spacing`/`radii` — an empty `tokens.spacing`
  after a variables-only sweep is expected, not an error.
- **Code Connect is usually empty** (`{}`) — plan for Phase-A self-bootstrap (`./mode-a.md`),
  and treat any future non-empty map as an upgrade.

## Field notes — source lifecycle at re-capture

### Source disappearance

A re-capture that cannot find a previously captured source (deleted Figma node, moved file,
retired variable, dead export) does NOT blank or replace the value. Keep the last verified
value with its verification date, mark it unavailable at source, lower its confidence where
appropriate — and never substitute a lookalike (a similar font, a near-enough hex) to fill
the hole. Newer is not automatically more authoritative either: a current exploration or
campaign file can legitimately lose to an older approved master. Keep both source entries
and record which won and why as a `decisions[]` DEC-* entry (`../CONTRACT.md` §Decisions
ledger), not as prose.

### Swatch vs implementation divergence

A labeled swatch and the value actually implemented in components can legitimately differ —
a named brand-color chip on a guidelines page vs the gradient or shifted hex the shipping
buttons really use. Do not "correct" either side to match the other. Preserve BOTH: the
swatch as the anchor (what the brand names), the implemented value as the production token
(what screens render), and note the discrepancy on the token so a downstream consumer knows
the split is deliberate, not drift. Compare visible labels against implemented values as a
capture step, and record material discrepancies instead of resolving them silently.

## capture.json → capture-figma.mjs

You (the model) make the MCP calls; the script does the writing. Aggregate the raw
results into `capture.json` beside the intended lock, mirroring the lock's sections
(same keys as `../design-lock.schema.json`: `meta.figmaFiles`, `tokens`, `fonts`,
`screens[]` with reference paths + figIds/rects, `componentMap` seeds) with MCP values
pasted verbatim. Then:

    node scripts/capture-figma.mjs --lock <project>/design-lock.json [--merge]

Run it with `--help` first for the exact flag set. Contract-pinned behavior: validates
against the schema, stamps `meta.capturedAt` + `meta.chromiumBuild`, writes the lock,
one-way derives `assets/tokens.css` + `assets/tailwind.tokens.cjs`; refuses to touch an
existing lock without `--merge`; exit 0 written, exit 2 bad/unparseable input. After it
writes: re-read the lock and resume the original task from it — not from your notes.

## Codebase tokens → capture-code.mjs (rung 2)

When the source of truth is a codebase, do not retype its tokens. Read them:

    node scripts/capture-code.mjs --root <codebase> --out <project>/capture.json
    node scripts/capture-figma.mjs --input <project>/capture.json --out <project>/design-lock.json [--merge]

`--out` has to lie outside `--root`: the reader writes nothing into the tree it reads.

The first command reads text and runs nothing in the tree. It takes CSS custom properties
with the scope each was declared in, Tailwind v4 `@theme`, top-level SCSS and Less variables
that are one reference or a plain value, and `*.tokens.json` files. It writes one bundle:
`codeCapture`, which says where every declaration came from (file, line, scope), its tier
(a literal is Measured, a resolved alias is Derived and carries its chain) and the reason
for each one it did not carry; and `variableDefs`, which the second command takes as it
takes a Figma capture.

Its rule is narrow on purpose: a value is carried only when the text alone decides it. The
reader does not compute the cascade, does not evaluate a preprocessor and does not convert
units. So expect lists, and read `codeCapture` before the second command. What it lists was
not carried, and each list is work for you, not noise:

- `conflicts`, and entries marked `not-settled`: one slot, or one name, with different
  values. No order, layer or file decides between them. The usual cause is a root that holds
  more than one system; point `--root` at one.
- `unresolved` and `cycles`: a reference with no declaration the reader can stand behind
  (nothing declares it, the name has several values, or one of its declarations could not be
  read). It is never given a value, and a `var()` fallback is not used in its place.
- `darkNotCarried`: a light value that would differ in the dark scheme because it refers to
  a name dark declares again. The reader does not copy it into dark; add the dark value
  yourself, from the rendered page.
- `unclassified`: a name no token family takes, or a value outside the family's notation.
  Lengths are px: `0.5rem` is not read as a number, because the root font size is not in
  the file. A colour is a hex or one colour function of numbers: a named colour and a bare
  channel list (`220 90% 56%`) are listed. A font family is one name: a font stack is listed.
  Typography is taken only as a whole role (`--font-<role>-family`, `-size`, `-weight`,
  `-line-height`); a size scale names no role, so map it to roles yourself and say so.
- `presentNotRead`: JavaScript and TypeScript theme configs, and files named like a token
  file that are not `*.tokens.json`. They are never evaluated. Read them yourself and add
  their values by hand, at the same rung.
- `notRead`: what needs a preprocessor (maps, functions, mixins, interpolation), with its
  line, and any page (`.html`, `.vue`, `.svelte`) that declares custom properties in a
  `<style>` block. Pages are named, not read: lift those values yourself, or move them into
  a stylesheet.

The SCSS, Less and token-file readers are proven on fixtures only; check what they carried
against the source the first time you use them on a real tree.

Exit 6 is not a pass: nothing usable was read, a bound stopped the read, or a file could
not be opened. The bundle then holds no `variableDefs` and the second command refuses it.
The bundle holds tokens only: screens, references, fonts and the component map are still
captured the usual way, in the same `capture.json` beside `variableDefs`.

## Fallback B2 — reference images only

When Figma MCP access is impossible (no auth path, exported mocks, live-product shots):

1. Get exports at a known scale (1× or 2×). Set `captureWidth/captureHeight/dpr` from the
   PNG itself; record `stateContract` per shot. No geometry ground truth exists → screens
   are `mode:"B2"`: no `figIds[].rect`, no geometry gate; pixel gate + mandatory human
   worst-region review instead (`./mode-b.md`).
2. Tear down before locking. When the references show more than one screen of a product, compare
   before you measure: crop every occurrence of each component, group the crops by kind (buttons,
   fields, cards, headers) and put each group on one sheet. A product that drifted shows several
   versions of one button, and a tear-down of the first screen alone freezes whichever version
   happened to be on it. Separate real variants (primary and secondary, default and disabled) from
   versions of the same thing with different values. For each of the second kind, keep every value
   with the screen it came from and record the one generation uses as a `decisions[]` entry
   (§Evidence tier, "Disagreement stays visible"). The sheet is the interface audit that design
   teams run before they build a system; Brad Frost's interface inventory is the known form.
   Then, for each component visible in the references, write a tear-down sheet:

       Source:     screen-home.png, primary CTA
       Observed:   background #0F5132; 15px/600; padding 10px 16px; radius 8px; shadow none
       Hover:      not observable in statics — mark unknown, do not invent
       Conclusion: generated component uses these exact values as baseline

   Components the system needs but the references don't show get a Derived Design:
   `Source: "Not found"` → concrete spec → `Justified by:` naming observed principles +
   consistency with observed components. Reason from the system; never guess.
3. Threshold: hold 30+ concrete values (hex, px sizes, weights, spacing steps, radii,
   shadow strings, letter-spacing) before writing the lock. Under 30 → keep measuring
   crops; a thin lock produces confident drift, not fidelity.
4. Declare the rung (ladder below). Every captured value states its source rung; rung-6
   values are flagged to the user as fallback, never presented as brand truth.

Authentic assets (B2 only; adapted from screenshot-to-code, MIT,
github.com/abi/screenshot-to-code):

- Imagery that exists in the reference — logo, hero photo, illustration, product shot — is
  EXTRACTED, not redrawn: crop it at native resolution into `reference/assets/`, named by
  content hash (`asset_<sha256[:24]>.png`), and reuse it verbatim. Generating a lookalike
  of a real mark is invention wearing a fidelity costume; the tear-down sheet's
  measure-don't-guess rule applies to pixels, not just values.
- Inspect every crop against its reference region before it enters a screen — wrong-region
  extraction is silent and survives the pixel gate (the wrong asset diffs clean against
  itself).
- Un-extractable imagery (occluded, or the asset IS the background) gets a Derived Design
  entry like any unobserved component: `Source: "Not found — occluded"` → what was
  generated in its place → `Justified by:`.
- The hash makes verbatim use checkable: the asset's hash filename must appear in the
  generated markup. Absent → something re-encoded or redrew it on the way through. Never
  embed the whole reference (or a large slice of it) as an image standing in for coded
  layout — that is the screenshot-as-background cheat by another name.

**Exception, under transforms (MEASURED 2026-09-02).** Verbatim reuse holds only when the
asset is composited at identity scale on integer device-pixel boundaries. Measured once, on
one icon: inside a container under `transform: scale(0.9615)` it was replaced with the
reference's own pixels, and the diff in that region fell from 114px to 66px, not to 0. The
mechanism is INFERRED from that one case: the compositor resamples a bitmap under a
non-identity transform, and the same is expected under fractional positioning or a container
whose layout scale differs from 1, but those were not measured. The honest options in
that case: reproduce the transform's effect by exporting the asset at its final device size
and placing it at identity, or accept the residual and record it in the report. Do not treat
a non-zero diff on a correctly-extracted asset as a wrong-region extraction; check the
container's computed transform and scale first.

## Live-page tokens → capture-url.mjs (rung 3)

When the source of truth is a page that is already live and you have no codebase, read what
it declares before you read anything off a screenshot:

    node scripts/capture-url.mjs --url <address> --out <project>/capture.json
    node scripts/capture-figma.mjs --input <project>/capture.json --out <project>/design-lock.json [--merge]

The first command opens that one page, keeps the stylesheets it loaded, and reads them with
the same reader as `capture-code.mjs`: the same families, the same lists, the same
`codeCapture`. Then it asks the page. A key is carried only when the root element computes
the declared value; every other one is in `urlCapture.live.disagreed` with both values. Read
that list: a long one usually means the stylesheet declares a value twice (a fallback and a
value under `@supports`), a script sets the theme, or the tokens live under a class the root
does not carry on this page.

`--carry-live` helps with the first reason and no other: where the text declares a fallback
for the root and then a newer notation for the root under an `@supports` the browser meets, and
the page computes the newer one, it takes the newer one. A value kept under a class or an attribute (a
theme), a dark value, and a value the text does not declare for the root stay in the list, and
are yours to read from the text. It does not check that the
newer notation comes after its fallback: read `fromPage` before you trust a value on a page
that shows a theme. Every value it takes is in `urlCapture.live.fromPage` and is
counted on the terminal: say that count, and name the keys, to whoever asked for the capture.
Such a value is one the reader of text would not have chosen by itself; give it
the tier Measured from a live page, not the tier of a declared token.

What comes back is the declared half of a system, proved against the page. It is not the
whole system:

- A site that declares no custom properties gives exit 6. Its colours, type and spacing are
  then yours to read from the rendered page (next section), at the same rung, and you say so.
- Roles are not named for you. A scale (`--color-blue-500`) is carried as a scale; which step
  is the primary action is a decision, recorded in `decisions[]`.
- The page is held to the host you named. If it redirects to another host the run stops with
  exit 5 and names it; run again with that address if that is the page you meant.
- One page, signed out, at one size. A token another page of the product declares is not here.

## Live-product reference capture (rung 3)

Adapted from the stitched full-page capture method in Skills by Meng To (MIT,
github.com/MengTo/Skills). A browser's one-shot fullPage screenshot silently lies on
exactly the pages worth capturing — lazy-loaded, scroll-animated, reveal-heavy pages
return a tall image that is mostly blank while a scroll-through looks perfect. These
shots feed B2 as reference images, so verify the capture before anything downstream
trusts it.

- **Stitch, never one-shot**: open the real page URL, scroll to the bottom once so lazy
  media and reveal sections mount, return to the top, step down in viewport-sized
  overlapping steps, capture each settled viewport, stitch vertically. Cut section crops
  from the stitched image only, never from a native fullPage screenshot.
- **Settle on a signal, not a stopwatch**: `readyState === "complete"`, then watch the
  DOM node count until it stops changing (an SPA fetches after load), then wait until
  every `img` reports `complete`. A fixed delay races an image decode whose duration
  depends on the network, which is why it fails inconsistently.
- **The window may not be the scroller.** On many SPAs the scrollable region is an
  `overflow-y: auto` container inside a fixed-height shell; scrolling the window captures
  one frame repeated down a tall image, which looks like a capture and is not. Find the
  element that actually overflows before capturing.
- **Capture from a clean, isolated browser profile** — cookies decide what the page IS
  before the screenshot decides what it looks like (a logged-in profile pointed at a
  product domain returns the dashboard, not the marketing site). Two successful-looking
  failures to detect by name: a bot check (mostly empty page, one centered button) and a
  login wall (a form containing a password input). Record which surface was actually
  captured.
- **Very tall pages shard**: past roughly 16,000px single captures start failing; slice
  into ~8,000px segments and join them.
- **Check the output, not the exit code**: crop the top and the bottom 1,500px of the
  finished image and look at both. It costs seconds and catches the two failures a
  successful run reports as success — a blank lower half, and a page that never scrolled.
- **Section crops are contiguous or they are wrong**: exact boundaries in page order, no
  skipped pixel rows, overlap only where sticky elements force it. A crop taken at a
  different scroll state reintroduces exactly the inconsistency the stitch removed.
- **Actuate before capturing an interaction state** (hover the card, scroll into the
  pinned section, let the canvas reach a representative moment), and verify the files,
  not just the call: every referenced image exists, is non-empty, and measures the
  expected dimensions. A zero-byte asset and a successful capture look identical in a
  task log.

## Context priority ladder — declare which rung, per value

| Rung | Source | Use |
|---|---|---|
| 1 | Design system / Figma variables (MCP capture) | as-is — this whole document |
| 2 | Codebase | lift EXACT values from token/theme files + 2–3 real components; never redraw from memory. `scripts/capture-code.mjs` reads the declared tokens for you (§Codebase tokens); the components are still yours to read |
| 3 | Live product | screenshot the URL at a known viewport. `scripts/capture-url.mjs` reads the tokens the page declares and keeps the ones the page agrees with (§Live-page tokens); what it paints is still yours to read |
| 4 | Brand assets / marketing | extract palette, type, mood |
| 5 | Competitor reference | demand URL or screenshot — never fuzzy training-data impressions |
| 6 | Known-systems fallback | declared to the user as a starting point, never final |

Each rung beats everything below it. The rung travels with the value into the
`<spec_adherence>` pre-flight (`./mode-b.md`) so every number in generated code traces
to its source.

### Evidence tier — declare how, not just where

The rung says where a value came from, not how it was obtained. A hex read from a Figma
variable and a hex eyeballed off a compressed marketing JPEG can both claim a rung; only
the method separates a fact from a reading. Every captured value names one tier beside
its rung.

| Tier | Meaning here | Example from this flow |
|---|---|---|
| Measured | read off the source by a tool call or a pixel probe, value unchanged | `get_variable_defs` returns the accent `#0F5132`; a B2 crop's pixel probe samples the CTA background |
| Derived | computed from Measured values by a stated rule | a type ratio from two measured sizes; capture-figma's px lineHeight → ratio |
| Inferred | what the source suggests but does not state | "the sparse palette suggests a restrained register"; a hover color the statics never show |

B2's "Derived Design" (a component the references do not show) is Inferred by this table —
the name predates the tier, and its `Justified by:` line is what an Inferred value owes.

- **Never promote.** A value keeps the tier it was obtained at until it is re-obtained a
  better way. An Inferred hex that looks right stays Inferred; a Derived ratio that lands
  on a round number stays Derived. Promotion is how a guess becomes a token nobody
  re-checks, and the gates then defend the guess.
- **Screenshot-only is a reconstruction.** From images alone (B2: exported mocks,
  live-product shots, any rung 3–5 image) colors and proportions can be Measured; font
  identity, CSS-pixel spacing when the export scale is unknown, breakpoints, motion and
  every unseen state stay relative or Inferred. Name what stayed relative in the capture
  notes — a reconstruction that reads as a full capture is the thin lock's confident drift
  with better paperwork.
- **Disagreement stays visible.** Two sources, two values for one slot (variable vs
  component spec, swatch vs implementation, codebase vs Figma): keep both with rung and
  tier, never average, and record which one generation uses as a `decisions[]` DEC-*
  entry (`../CONTRACT.md` §Decisions ledger), `status: "provisional"` while it rests on an
  unconfirmed reading. An averaged value was measured nowhere.

The tier travels with the rung: into the `<spec_adherence>` pre-flight
(`accent #0F5132 (rung 1, measured)`) and into the `rationale` of any `decisions[]` entry
that rests on the value, so a later pass can tell a settled number from a reading.
