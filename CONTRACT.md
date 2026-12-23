# Shared contract — fidelity-machine

Every script, reference, and per-system SKILL.md obeys this file. It exists so
independently-written parts cannot drift. If a change is needed, change it HERE first, then
conform the parts.

## Topology: one shared ENGINE, thin per-system SKILLS

The machinery is design-system-agnostic and lives ONCE in the engine. Each design system gets
its own thin skill (slash command + lock + fonts + captures) scaffolded from the engine's
template. Fix a script → every system benefits; add a system → scaffold + capture, no code.

```
~/.claude/fidelity-machine/           # THE ENGINE — shared, not a skill, never registers
├── CONTRACT.md                      # this file
├── design-lock.schema.json          # JSON Schema for every design-lock.json (the SSOT shape)
├── skill-template.md                # per-system SKILL.md template ({{SYSTEM_NAME}} etc.)
├── skill-scaffold/                  # the project tree around a SKILL.md (durable docs, evals, capture ledgers, media formats, tool contracts) — instantiated by new-system.mjs; see its README.md
├── RELEASING.md · SECURITY.md       # release discipline (human half of release-check) + security policy
├── package.json + node_modules/     # runtime deps: pixelmatch, pngjs, playwright (browsers cached globally); @ui-sdk/react and @ui-sdk/core at one exact version, bundled into React component fixtures and held to runtime/ui-sdk's version by ui-sdk.mjs verify
├── docs/                            # the recording the README shows
├── fixtures/golden/                 # engine self-test fixture + fault-injection target
├── fixtures/lint/                   # negative fixtures for the lint, at least one per section, with manifest.json (lint-negatives.mjs runs them), and the lint's unit tests (node --test)
├── fixtures/layout/                 # the layout audit's tests (node --test): one bad and one good page per rule
├── fixtures/docs/                   # the documents held to the tree (node --test): commands, paths, counts, this diagram; and the guidance held to the lint: no reference, template or guide shows code the lint fails without saying it is wrong; a scaffolded skill's entry file held to the references (every one named, every named path there), to its frontmatter and to a size ceiling; setup-check held to what the other scripts send the reader to it for; every action the workflow uses held to a full commit
├── fixtures/harness/               # tests of the scripts as a set (node --test): without a browser (it cannot launch; the package is missing) and with a lock or screen that is not there, every script exits 2 or 5 and names what is missing, never 0 or 1; scripts are enrolled by reading scripts/; no script starts the browser except through launch-core.mjs (a scan of scripts/, proven on planted calls), a page that is neither a local file nor on loopback gets the sandbox or exit 5, and one that leaves its class after it was opened is exit 5; path-core.mjs's rules on real folders and links
├── fixtures/mutation/              # mutation-run's own tests; the lists of planted breaks themselves sit beside the suites they prove, named for the suite
├── fixtures/verify/                # verify --check's tests: FRESH, STALE, FAILING, INCONCLUSIVE, UNMEASURED on a two-screen project with stub gates
├── fixtures/capture/                # capture-figma's unit tests (node --test): composite parsing, incl. the letter-spacing unit refusal; scope routing; the runtime/figma scripts run under a mock of the Plugin API with their output fed to capture-figma, and the read-only guard that scans them; capture-figma's refusals before it writes: a token that would break out of `tokens.css`, a family or a value of the wrong shape, a name, date or lock path that would end the comment the derived files open with, a font entry that would break out of a fixture page's `@font-face` rule; capture-code's tests: one tree per shape of codebase (kept as text in a module and planted in a temp folder), exact values, lines and scopes, one line for every way of writing a scope and for every value a family takes or refuses, every bound at its edge, the round trip through capture-figma into a schema-valid lock with every key landed, and the scan that holds the script to reading text and running nothing; capture-url's tests: a server on a loopback address per case, the real CLI run at it, the keys carried and every value the live page did not agree with, the hosts asked, for each way a page's main frame can leave its host, that nothing was written and the other host was not asked (a window the page opens: that nothing was written), and a page that works against the reader: one that never gives the browser back, a stylesheet that never ends, dialogs without end, a replaced `getComputedStyle`, a move to another page of its host, a file planted at `--out` during the run; `--carry-live` on a value of the key's kind, one that is not, one that holds a block, one a script set, a theme under a class, an attribute or a colour scheme on a light and on a dark root, and a role left incomplete
├── fixtures/operable/               # the operability audit's tests (node --test): one bad and one good page per rule, the judge's unit cases, the CLI's exit codes
├── fixtures/motion/                 # the motion verb's self-test: a lock with motion and devices tokens, a golden film, a golden deck, a golden devices film, one negative per gate (manifest.json)
├── runtime/ui-sdk/                  # the vendored behaviour runtime (UI SDK, Apache-2.0, one pinned version; NOTICE): headless elements that wrap a design system's own markup, the pattern checker operability-audit.mjs drives, COMPOSITION.md, VENDORED.json with every file's hash; a copy, never edited by hand; linked into a capture as <lockDir>/ui-sdk by ui-sdk.mjs link
├── fixtures/ui-sdk/                 # ui-sdk.mjs's tests (node --test): verify, link, update from unpacked packages, an offline render of a capture that links the runtime, a wrapped golden screen that stays byte-identical
├── runtime/motion/                  # the browser kit for films and clicker decks (the picture as a function of time) + the engine skeletons; linked into a capture as <lockDir>/kit by motion.mjs new, never copied
├── runtime/figma/                   # plugin-sandbox scripts the model pastes into the Figma MCP's use_figma (not CLIs, no exit codes): inventory.js (styles and variables with their units, modes and scopes → a capture.json fragment), components.js (one page's component sets), binding-census.js (how much of a sheet's masters is bound to tokens); read-only by contract, held by the plugin-scripts test under fixtures/capture; README.md states each one's contract
├── scripts/
│   ├── new-system.mjs               # scaffold ~/.claude/skills/<name>/ (or <dir>/<name>/ with --out) from skill-template.md + skill-scaffold/
│   ├── setup-check.mjs              # readiness gate — core deps (one missing: exit 2) and the optional tools some scripts need (reported, never a failure); NEVER installs
│   ├── capture-figma.mjs            # Figma MCP output → design-lock.json + derived token artifacts (§Provenance)
│   ├── capture-code.mjs             # a codebase's declared tokens (CSS custom properties, SCSS and Less variables, DTCG files) read as text → the capture bundle capture-figma takes; carries only what the text alone decides and lists the rest; runs nothing it reads, writes no lock
│   ├── capture-url.mjs              # a live page's declared tokens: the stylesheets the page loaded, read by capture-code, each value carried only when the page's root computes it; the page is held to the host it was named by (§Browser launch); writes no lock
│   ├── render.mjs                   # deterministic screenshot + geometry dump
│   ├── launch-core.mjs              # the one place a script starts the browser: sandbox and file access decided by where the page is (§Browser launch)
│   ├── geometry.mjs                 # DOM boxes vs lock figIds rects
│   ├── layout-audit.mjs             # DOM boxes vs themselves (no ground truth): box fit, insets, panes, pictures that did not load
│   ├── layout-audit-core.mjs        # the in-page audit render.mjs runs; rules and thresholds
│   ├── operability-audit.mjs        # rendered operability audit, no ground truth, run on its own (not in verify's ordering): names, id references, links that lead nowhere, role states, keyboard reach, painted focus, then the keys of every widget through the borrowed pattern checker
│   ├── operability-core.mjs         # its page collectors, the Tab walk, the pattern pass and the judge; rules and thresholds
│   ├── ui-sdk.mjs                   # the vendored behaviour runtime: link it into a capture · verify its hashes · outdated · update (references/behavior-kit.md)
│   ├── pixelmatch-threshold.mjs     # single source for PIXELMATCH_THRESHOLD; diff.mjs and any skill-side colour-drift instrument that must agree with it import this instead of duplicating the literal
│   ├── diff.mjs                     # pixelmatch gate: global + per-tile + triplet crops
│   ├── probe-blind-spots.mjs        # measures a screen's blind spots: injects fixed faults one at a time, reports which gate (if any) catches each (§Blind-spot probe)
│   ├── eval-correction.mjs          # correction-experiment runner: A/B/C conditions, outcome labels, intent-preservation judge (evals/HARNESS.md)
│   ├── colour-census.mjs            # colour-drift gate: catches uniform shifts below diff.mjs's YIQ cutoff
│   ├── adherence-lint.mjs           # static gate: tokens, fonts, microcopy, jargon, disclosures, caps
│   ├── motion.mjs                   # films and clicker decks: new · check · stills · export · serve · --self-test (runtime/motion/README.md)
│   ├── continuity-core.mjs          # what motion.mjs check records from a drawn frame and how it is judged: continuity (the in-page box recorder and the frame-to-frame analysis: jumps, pops), reading-time (the text recorder, its timing and its verdict) and picture fit (the picture recorder, its judge and its verdict)
│   ├── path-core.mjs                # a path somebody else wrote, turned into an open file or a reason: contained, of a listed type, a regular file, under a size cap (§Files read by path)
│   ├── activity.mjs                 # the on-screen action of a prototype clip, as segments for a device zoom (references/device-mockups.md)
│   ├── verify.mjs                   # orchestrator: per-screen lint→render→geometry→diff→census, loop control
│   ├── contract-guard.mjs           # meta-gate: enforces THIS document's invariants mechanically
│   ├── mutation-run.mjs             # planted breaks: applies a list of one-line breaks to a copy of the tree and requires the suite to fail for each
│   └── release-check.mjs            # publish readiness: brand-leakage sweep, fresh-install sim, budgets
└── references/                      # vendored frozen guidance (loaded on demand)
    ├── spec-capture.md              # how to capture a DS (Figma MCP flow, node links, tear-down)
    ├── mode-a.md · mode-b.md        # compose-from-library / generate-from-tokens rules
    ├── pixel-diff-tuning.md         # thresholds, masking, noise floor, failure modes
    ├── taste-and-composition.md     # craft heuristics within the system's vocabulary
    ├── delegation.md                # build-then-attack: running capture/repair/verify with cheap agents
    ├── behavior-kit.md              # making a screen work without changing how it looks: wrapping our markup in the vendored runtime, styling from state, proving it
    ├── scope-contract.md · surface-classes.md · measurement-discipline.md   # the scope contract; touch and pointer surfaces; numbers from renders, not from memory
    ├── ia-and-navigation.md · modern-css.md · color-science.md · variations.md   # information architecture; modern CSS capabilities; colour for the capture and the gates; variations
    ├── dataviz-craft.md · diagram-craft.md   # charts and dashboards; diagrams
    ├── motion-craft.md · motion-media.md · device-mockups.md   # motion craft; films and presenter-paced decks; a screen on a phone, a tablet or a notebook
    ├── slides-and-decks.md · event-screens.md   # decks; agenda and speaker slides
    ├── print-collateral.md · print-guides.md · multi-page-print.md · large-format-textile.md   # print collateral; the guide page that travels with a file; brochures and booklets; banners, walls, backdrops
    ├── eval-harness.md              # ranking configurations, not artifacts
    └── microcopy-*.md               # copy patterns, voice/jargon/localisation, a11y+i18n

~/.claude/skills/<system-name>/      # ONE PER DESIGN SYSTEM — e.g. acme-banking
├── SKILL.md                         # instantiated from skill-template.md; binds ENGINE + LOCK
├── AXIOMS.md · DECISIONS.md · LESSONS.md · REGENERATE.md · CHANGELOG.md   # durable docs (scaffolded)
├── evals/{evals,tasks}.json · evals/HARNESS.md   # trigger cases + temptation/neutral task suites + the correction-experiment contract, run via the engine's eval-correction.mjs
├── gauntlet/LANES.md                # standing-board lane contracts (the skill implements them as its own gauntlet script)
├── references/playbook.md           # occasion → asset → channel routing for the media layer
├── tools/README.md                  # contract-first specs for skill-side pipelines (deck/print/brand-lint)
├── motion/<id>/ · .motion/<id>/     # time-driven pieces (index.html + piece.js; from motion.mjs new) and their regenerable stills, sheets, MP4s, takes
└── captures/<capture-name>/         # the system's world
    ├── design-lock.json             # the frozen SSOT for THIS system
    ├── capture.json                 # raw Figma capture bundle (re-derivable input)
    ├── BRAND-FACTS.md · MOTION.md · GATE-BLIND-SPOTS.md   # capture ledgers: facts + sources, motion values, measured gate blind spots
    ├── formats.json                 # canvas/print presets (screen px-first, print mm-first)
    ├── templates/{slides,social,print}/   # media-format skeletons (LAYOUTS.md / ARCHETYPES.md / PRINT-LAYOUTS.md)
    ├── components/                  # ANATOMY LIBRARY — one spec .md per Figma component
    │   ├── INDEX.md                 # name → nodeId → spec file, grouped by category
    │   └── SELECTION.md             # route by intent + "never pick" traps
    ├── fonts/*.woff2                # bundled brand fonts (licensed — keep local)
    ├── reference/                   # reference images + APPROVALS.md (human arming: PENDING → APPROVED)
    ├── assets/tokens.css + tailwind.tokens.cjs + tokens.dtcg.json   # DERIVED from lock — hand-editing banned (§Provenance)
    ├── <screen>.html                # generated screens
    └── .render/ · .report/         # pipeline artifacts (regenerable)
```

**Anatomy-library rule (Mode B):** before composing ANY region, check `components/INDEX.md` for a
matching captured spec and build from its exact values. Screenshot tear-downs are a fallback ONLY
for components with no spec — and each such gap is a capture task to name in the report, not a
license to guess. Specs record Figma-verbatim values (paddings, radii, type roles, variable slots)
and are one-way captures: to change one, re-capture from Figma, never hand-tune.

Scaffold a new system: `node ~/.claude/fidelity-machine/scripts/new-system.mjs --name <kebab> [--title "…"] [--out <dir>]`
— SKILL.md plus the full project tree above (from `skill-template.md` + `skill-scaffold/`) —
then run the capture flow (references/spec-capture.md) into its `captures/` dir.
`--name` is the skill's folder and the `name` of its frontmatter: lowercase words joined by single
hyphens, as long as a skill's name may be and no longer. `--title` is one line of text. `--out <dir>`
writes the skill to `<dir>/<name>/` instead of the home skills folder; SKILL.md then names the
lock from the skill's own folder and the capture note names the engine as `ENGINE`, so no file of
the skill holds a path of the machine it was made on.
Exit 2, with nothing written: a name that breaks the rule, a flag the script does not know, a
flag with no value or an empty one, an `--out` that is a file or below one, a title that holds a
line break or another control character, a title that takes the frontmatter description past the
length a skill's description may have, a skill that already exists. A folder that cannot be
written is exit 2 as well; what that run made is removed again, and nothing else.
`skill-scaffold/README.md` states the staged build order (capture → anatomy → gated sections →
media formats → gauntlet/evals).

**Fixtures (component pixel-verification):** `build-component-fixture.mjs` bundles a React
fixture (`<skill>/library/fixtures/<name>.fixture.tsx`) into `<lockDir>/components-fixtures/<name>.html`
— a GENERATED demo harness that may reproduce reference chrome verbatim (dark canvas hex, Figma
placeholder colors). It is a pipeline artifact, excluded from source lint like `.render/`. The
shipped artifact is the component source in `<skill>/library/src/` — tokens-only, fully linted.
Component verification screens are lock `screens[]` entries (`component-<name>`) diffed against
`reference/components/<name>.png` at the Mode-A threshold; on pass the component registers in
`componentMap` with `sourceSha` + `verifiedDiffPct`.

Per-project artifacts live next to the project's `design-lock.json`, not in the engine:
- `.render/<screenId>.png` + `.render/<screenId>.geometry.json` — render.mjs output
- `.report/<screenId>.diff.png`, `.report/<screenId>.report.json`, `.report/<screenId>.tiles/` (triplet crops) — diff.mjs output
- `.report/verify-report.json` — verify.mjs aggregate

## Exit codes (uniform across ALL scripts)

| Code | Meaning | Actionable by |
|---|---|---|
| 0 | pass | — |
| 1 | fidelity/lint failure — real finding, feed evidence back to the model | model fix round |
| 2 | setup/usage error (missing dep, bad args, unparseable lock) | human/setup |
| 3 | DIMENSION_MISMATCH — render dims ≠ reference dims. Config error, NOT a fix target. Never silently resample. | lock config |
| 4 | FONT_PARITY — a required `document.fonts.check()` failed. Refuse to screenshot a fallback. | fonts/bundling |
| 5 | render failure/timeout | environment |
| 6 | INCONCLUSIVE — the tool could not judge: nothing to measure, geometry still moving when measured, or a picture that another origin did not deliver or that was still loading after the wait. Not a pass, not a finding; never a fix target for the model. A real finding (1) and the setup codes (2–5) take precedence over it. | re-run after settling the page and with the network its pictures need, or declare what to audit |

`verify.mjs` exits non-zero if ANY hard gate fails; its report says which. Every screen in its report has a `status` of `pass`, `fail` or `inconclusive` and a `manualReview[]` list of what no script judged; verify exits 6 only when nothing failed and at least one screen is inconclusive.

## Invocation contract

All scripts: `node scripts/<name>.mjs --lock <path/to/design-lock.json> [--screen <id>] [flags]`.
- `render.mjs --lock L --screen S [--accept-no-sandbox]` → writes `.render/S.png` + `.render/S.geometry.json` + `.render/S.layout.json` (the in-page self-consistency audit of `layout-audit-core.mjs`, measured after the capture); the geometry carries `launch {target, sandbox, fileAccess, accepted, landed}` (how the browser was started and where the page landed; a page that is neither a local file nor on loopback is opened sandboxed or the run exits 5, §Browser launch), `network {mode, allowHosts}`, `externalRequests[]` (every request that left the lock's tree — url with credentials stripped, host, resourceType, failed, blocked) and `externalRequestCount`; when the count is non-zero one stderr `render note:` line names the hosts (§Determinism invariant 8); with lock `render.network: "offline"` any external request to a host not in `render.allowHosts` is refused and the run exits 5 before writing output
- `capture-figma.mjs --input C --out L [--merge]` · `capture-figma.mjs --derive --lock L` → writes the lock + derived token artifacts (§Provenance). A `Font(...)` composite's `letterSpacing` is converted to em by its unit: an inline `%` or `px` suffix wins, else the bundle's `letterSpacingUnit` (`"percent"` → value/100, `"px"` → value/size); a non-zero bare value with no declared unit is exit 2 naming every affected role and both readings, because Figma's MCP drops the unit and the two readings differ by a factor of size/100. Any other `letterSpacingUnit` value is exit 2. An optional `variableScopes` (`{ "<variableDefs key>": ["CORNER_RADIUS", …] }`, the Plugin API's `Variable.scopes`, written by `runtime/figma/inventory.js`) routes a numeric value no name family claims by its declared scope (`CORNER_RADIUS` → `tokens.radii`, slot = the whole name; `GAP` → `tokens.spacing`) and warns, never fails, when a name's family and its declared scopes disagree (a `Radius/…` variable scoped `GAP` only); any other shape of `variableScopes` is exit 2. Before the lock or a derived file is written, on a capture and on `--derive` alike, a lock that holds any of the following is exit 2 naming the place: nothing is written, no folder is made and nothing is stripped. A token value or slot name that could break out of its declaration in `tokens.css` (a control character or a line break, `;`, `{`, `}`, `<`, `>`, a backslash, `/*`, a string or a bracket left open, a bracket that closes nothing), because other scripts inline `tokens.css` into a page; the rows this check reads are the rows the file is written from. A token family or value that is not of the shape the schema gives it (`colors`, a scheme, `radii`, `typography`, a role or `elevation` that is not an object; a `spacing` that is not a list; a colour, shadow or font family that is not a string; a spacing step, radius, size, weight, line height or letter spacing that is not a number). `*/`, `<`, a control character or a line break in the lock's name, its capture date or the path of the lock file, or a name or date that is not a string: they sit in the comment at the top of `tokens.css` and of `tailwind.tokens.cjs`, and a comment that is ended there is CSS in the one and JavaScript in the other (`tokens.dtcg.json` holds them in a JSON string). A `fonts` entry that could break out of the `@font-face` rule `build-component-fixture.mjs` writes from it into the style element that holds `tokens.css`: the family as it is written in quotes, each file as it is written in its `url()`, a weight that is not a number, an entry of the wrong shape. Known narrowing: a font family written with a CSS escape (`Font\ Awesome\ 6`) was written before and is refused now, because a backslash is refused wherever it stands; write the name itself (`Font Awesome 6`) and the writer quotes it. A lock edited by hand is looked at when it is derived again, not before: `build-component-fixture.mjs` reads `fonts` as it finds it
- `capture-code.mjs --root <dir> --out C [--max-files N] [--max-bytes N]` → reads the design tokens a codebase declares, as text, and writes one file: a capture bundle with `codeCapture` (every declaration read, with its file, line, scope and raw text, and either the `variableDefs` key it reached or the reason it reached none) and, on exit 0 only, `variableDefs` (the input `capture-figma.mjs --input` takes). It takes no `--lock` and writes none; nothing under `--root` is executed, imported or changed, and `--out` may not lie inside `--root` nor be a link, a folder or anything else that is not a regular file. Its rule: a value is carried only when the text alone decides it; everything else it read is listed with the reason, and it never picks a winner. Read: CSS custom properties with their scope (`:root`, `html`, `:host`, `.light`, `[data-theme="light"]` and Tailwind v4 `@theme` are light; `.dark`, `[data-theme="dark"]` and a root scope inside `@media (prefers-color-scheme: dark)` are dark; `@layer` is seen through; every other scope, a nested rule and any other condition included, is kept with the entry and reaches no lock slot), top-level SCSS `$name` and Less `@name` variables whose value is one reference or text a family takes as it stands, and `*.tokens.json` in the DTCG shape (a scheme only as `color.light.<slot>` and `color.dark.<slot>`). The SCSS, Less and DTCG readers are proven on fixtures only: no real tree read so far declares a token that way. One name, one value: every declaration of a name in a scheme is looked at, in every file, and when they do not give one value, or one of them could not be read, the name is not settled: no declaration of it is carried and nothing that refers to it is. A key written twice in one object of a token file is such a case (JSON keeps one of the two and the other is not seen): it is listed under `notRead` with its line, and no token under that key is carried, nor one whose `$value` or `$type` is written twice. Order, specificity, `@layer` and the file a reference sits in are not weighed, and two declarations in one rule are no exception. A `variableDefs` key reached with different values is listed under `conflicts`. A reference to nothing, to a name that is not settled, or deeper than the chain bound is listed under `unresolved` with no value (a `var()` fallback is recorded, not used); a cycle is listed under `cycles`; a light value that would differ in the dark scheme through an alias is never copied into dark and is listed under `darkNotCarried`. A value is carried into a family only when the whole of it is that family's notation (a colour is a hex or one colour function of numbers, never a named colour or a bare channel list; lengths are px, and rem and em are not converted; a shadow is `none` or layers of lengths and at most one colour; a font family is one name, so a font stack is not carried; a typography role only whole): anything else is listed under `unclassified` with its line and the reason. JavaScript and TypeScript theme configs are never parsed or run: each is listed under `presentNotRead`, and so is a file named like a token file that is not `*.tokens.json`. What needs a preprocessor is listed under `notRead` with its line. Pages are named, not read: an `.html`, `.vue` or `.svelte` file whose `<style>` block declares custom properties is listed under `notRead` with the line of the block, and its tokens are not in the bundle. `@import`, `@use` and `@forward` are not followed. A symlink under the root is never followed; `node_modules`, `dist`, `build`, `out`, `coverage` and dot-folders are never entered. The same tree gives the same bytes. Every bound is in `codeCapture.limits`. These stop the read: `--max-files` (default 20000 entries of the tree), `--max-bytes` (default 1048576 per token file), 20000 declarations in all, and nesting over 32 deep (blocks of a stylesheet; in a token file, brackets open at once under its top level, what a `$value` holds counted: it is measured before the file is parsed, and nothing of such a file is read). These set one item aside by name and let the read go on: a name over 100 characters (in a token file it is listed by the head of its name, without a line, and its path is neither kept nor built, so the work grows with the size of the file), a value over 1000 (as written, or once the names it refers to are filled in), a value that refers to more than 8 names, a chain of names over 16 long, a selector over 200 characters. Exit 0 = the read was complete and `variableDefs` holds at least one key; exit 2 = usage, a root that cannot be read, an `--out` that cannot be written, or an error the script did not expect, each as one line; exit 6 = no declared token was read, none reaches a lock slot, a bound stopped the read, or a file or folder could not be opened: the bundle is still written, so no older one stays in its place, and it holds no `variableDefs`, so `capture-figma.mjs` refuses it. It has no exit 1
- `capture-url.mjs --url <http(s) address> --out C [--timeout <ms>] [--carry-live] [--accept-no-sandbox]` → opens the one page named, in the pinned Chromium started as §Browser launch says (a page that is not local gets the sandbox or is not opened; the bundle carries the same `launch` record), in a fresh profile with no cookie, storage, service worker, download or permission, at 1280 × 800, and writes one file: a capture bundle with `urlCapture`, `codeCapture` and, on exit 0 only, `variableDefs` (the input `capture-figma.mjs --input` takes). It takes no `--lock` and writes none. What it reads: the body of every stylesheet the main frame's document was answered with over http(s) (a `blob:` sheet too; one given as a `data:` address is not read and not listed) and the text of every `<style>` element, once the document, the count of sheets arrived, the sheets on their way and the `<style>` elements with the length of their text have been the same three looks in a row, 250 ms apart. A page that moves to another page of its host (a refresh, a script) starts the list again when the browser tells of the new document: the sheets read are those of the document that is there at the end, and a move after they were read is exit 6. An answer with no document (204, a download) is not a move. A document a script writes in place of its own (`document.write`) is not told of: the sheets of the page as loaded stay listed, and the live check decides as ever. Whatever the script asks of the page it asks in a script world of its own, where the page's scripts do not run, so a page cannot answer for the browser; a dialog the page opens is dismissed; those texts are handed as files (`sheet-NNN.css`, numbered inline first in document order, then linked by address and content hash, never by arrival) to `capture-code.mjs`, whose rules and lists apply unchanged and whose `codeCapture` is kept as written. Its own rule: a key is carried only when the live page agrees. For every key `capture-code` carried, the root element's computed value of each custom property that reaches it is read (a `color/dark/` key with the page told to prefer dark) and compared as text, with the white space CSS knows folded outside quotes and no other character; a key whose value differs is not carried and is listed in `urlCapture.live.disagreed` with the declared and the live value, the live one cut at 1000 characters (another sheet or condition won, a script set it, or its scope is one this page's root does not carry). `--carry-live` changes that for one case and says so: where the text and the page differ on a light key, the value the page computes is carried when, for every name of the key, the text itself declares that value at the bare root (`:root` or `html`, nothing else in the selector) under one `@supports` condition, written in parentheses, that the page's browser says it meets (a fallback first and a newer notation after it), and it is a value of the key's kind, which the same reader decides. A value declared under a class or an attribute (a theme, whatever it is called), under `@media`, `@scope`, `@container` or any other rule, or nowhere at the root (a script set it) is never taken, nor is a value the text declares for that name both at the root and somewhere else (the root may compute it for the other reason), and neither is a `color/dark/` key (the script can tell the page to prefer dark and cannot know the page has answered), so a theme the text shows is not filled into another. One limit is left, and it needs three things at once: a met root rule that loses to another root rule (the newer notation written before its fallback), a page showing a theme, and that theme reaching the losing rule's exact value by a way the text does not show as that value (`var()`, `!important`, a sheet that is not read, a script). Then the theme's value is taken for the light key; it is in `urlCapture.live.fromPage` like every other. The kind is decided so (the live values are written as a sheet of their own and read by `capture-code.mjs`, and one is taken only when it reaches the key it was read for; a value holding a brace, a semicolon, a backslash or a comment mark is never written into that sheet). Each such key is in `urlCapture.live.fromPage` with its names, what the text declared and what was taken, `urlCapture.carryLive` says the flag was given, and the terminal counts them on a line of its own; such a value is one the text declares and the reader of text would not have chosen by itself. In both modes a typography role left without its family, size, weight or line-height is dropped whole (`live.roleNotWhole`). The guard: the page stays on the host it was named by. The browser holds every document request of the page, each hop of a redirect included, until it is judged; one for the main frame that names another host ends the run, exit 5, before it is sent, so that host is never asked; a main-frame request for another host by a window the page opened ends the run as it is asked for, so that one request has been made; a main frame sent to an address that is neither http(s) nor a file (`blob:`) ends it too. Another port is another host. What the page takes from elsewhere (a stylesheet, a script, a picture, a frame inside it) is not refused, and every host asked by a request of the page or its frames, or by a socket the page opens, is in `urlCapture.hosts`; a sheet of a frame is not read. The address is recorded as origin and path: a query and a fragment are asked for as given and this script writes them nowhere, for the page, its sheets and every error (text the page itself puts in a value or a stylesheet is the page's, and is written as read); an unknown argument is named by its flag alone and a bare word not at all; and an address holding a name and a password is refused (exit 2), as is `file:` (that is `capture-code.mjs`). `urlCapture` also holds `address`, `landed` (the address the page shows at the end, which a script can set), `viewport`, `settled`, `sheets[]` (file, kind, where from, bytes, sha256) and `sheetsNotRead[]` (a status that is neither 2xx nor a redirect, a failed request, a body that could not be read). Text from the page or the browser reaches the terminal as one line without control characters, at most 300 characters. Not read, and so absent and never wrong: a sheet built in script (no text of it arrives), a scope held by an element other than the root, the page at another size or signed in, and anything a site does not declare as a custom property. The same bytes served give the same bundle, for a page whose scripts do the same thing each time and whose values hold still; a page that changes close to the end of the timeout, or moves just as it is read, may be exit 0 on one run and 6 on the next, never a wrong value. Exit 0: at least one key carried · 2: usage, an `--out` that is a link, a folder or not a regular file, or that cannot be written (found when the bundle is written, after the page was read), something put at `--out` during the run, the browser package missing, `capture-code.mjs` failing, or an error the script did not expect · 5: the browser did not start, the page did not load or answered 400 or above, it left its host, the browser could not be asked, or the run had not finished 5 s after `--timeout`; nothing is written · 6: the sheets did not settle within `--timeout` (default 30000, at most 600000), the page moved to another document after its sheets were read, no declared token reaches a lock slot, or no value was carried; the bundle is written without `variableDefs`. Never 1, and no stack trace. A file already at `--out` is removed before the page is opened, so no older capture is left where this one was expected; the bundle is then written once, to a name nothing is at, so it is never written through a link (a link on the way to its folder is followed)
- `geometry.mjs --lock L --screen S` → reads `.render/S.geometry.json`, writes `.report/S.geometry.json`
- `layout-audit.mjs --lock L --screen S [--strict]` → reads `.render/S.layout.json`, writes `.report/S.layout.json`; judges the rendered boxes against themselves, no ground truth needed (so it runs for B2 too): a control whose content, padding and borders need more height than it has and a container whose last child sits inside its own bottom padding are ERRORs (exit 1), and so is a picture the page shows that did not load (`picture-missing`: an `<img>` that is complete with no natural size, read at the source a `<picture>` or `srcset` chose; an SVG `<image>` and every layer of a `background-image`, the page's own included, whose address is asked for once more only where that stays on the machine or with the origin that served the page; a wrong path and an empty file read the same; one finding per address, with the number of places and the address as the way there from the page (a climb back up for a picture above the page's folder), a `data:` address cut short; a picture under `display:none` or `visibility:hidden` is not judged, one at `opacity: 0` is, because a picture that waits there to fade in is the one that stays there when it fails; an `<img>` with no address at all is not a picture that failed, since a script may give it one later; a lazy picture outside the frame that the browser never asked for and a picture from another origin shown as a background or inside an SVG are not judged and are counted in `manual[]`; a `blob:` background and a background that holds an `image-set()` are not read; an `<img>` from another origin that did not arrive, and any picture still loading after 2 s, are deferred); words under 8 px from their surface's edge, type under 10 px, a number and unit broken over two lines, one-line rows over 3.4× their type, a `[data-pane]` left more than 65 % empty, one nav mixing filled and outline glyphs, an emoji where an icon belongs, a box that cuts its own words with no ellipsis or clamp (`text-clipped`: measured on the words against the clip edge, never on an inline box, a scroller or a child's words) and two controls in one layer sharing more than 25 % of the smaller one's area (`control-overlap`: per-line rects, clipped by hidden overflow; nesting, a control placed inside another and a dialog, menu or fixed bar over the page are not judged) and a painted colour no token reaches (`colour-unbound`: every custom property on the root or a `[data-theme]` scope that is or holds a colour is forced to one sentinel on every element, and a text, background, gradient, border, outline, shadow, fill or stroke colour that did not move is reported once per colour with its count; absolute white and black are a `manual[]` note, as in the lint; a page that declares no colour token is not judged and says so) are WARNs (exit 1 only under `--strict`); an `<svg>` of up to 64 px in a flex row or column drawn smaller than the size it takes with shrinking switched off is `icon-squeezed` (ERROR when nothing of it is left, WARN past 1 px), and an `<svg><use>` that names an id nothing on the page has is `icon-missing` (ERROR, one per name; an icon in another file is counted in `manual[]`, not judged); a screen whose `locales` (its own, else the lock's `content.locales`) include a right-to-left one is also laid out mirrored by `render.mjs` (`dir="rtl"` on the page as written, measured, put back), and what leaves the frame or is cut by a box only then is `rtl-overflow`, an ERROR, one finding per page naming the elements and the pixels each loses (boxes are read, not scroll widths, so a page that hides its sideways overflow hides nothing; what is lost in both directions, what a sideways scroller holds and what is moving by itself are not findings; a page already right to left is not flipped); `data-layout-ignore` opts a subtree out; an element still animating when measured is deferred, like a picture that another origin did not deliver or that was still loading, and the run is INCONCLUSIVE (exit 6), as is a page with nothing to measure. The report keeps `manual[]`: what the audit does not judge (optical centring, contrast, states, motion)
- `operability-audit.mjs --lock L [--screen S] [--strict] [--no-patterns] [--max-stops <n>] [--ready-timeout <ms>] [--accept-no-sandbox]` → renders each screen itself in the pinned Chromium (the screen's `captureWidth` × `captureHeight` and `colorScheme`, always dpr 1, the same `[data-render-ready]` contract as render.mjs; the browser is started as §Browser launch says, and the report carries the same `launch` record) and writes `.report/S.operable.json`; it reads nothing else from the lock and no reference, so it holds for any design system. verify.mjs runs it as a gate for every screen with `"operable": true`; on its own it audits whatever screen it is given. ERRORs (exit 1): a control whose computed accessible name is empty (the name Chromium's accessibility tree gives it); a `radiogroup`, `tablist`, `listbox`, `tree`, `grid`, `treegrid`, `dialog` or `alertdialog` role exposed with no name (`unnamed-group`; it stays out when the pattern checker already said so about the same widget); `aria-labelledby`, `label[for]`, `aria-controls`, `aria-owns`, `aria-activedescendant` or `aria-errormessage` naming an id that is not in the document (`aria-controls` on a trigger with `aria-expanded="false"` is allowed); a link to a place on its own page where no element has that id and no `<a>` that name (also `broken-reference`; `#top` is the browser's own; only a fragment shaped like an id is read: one with `/`, `!`, `?` or `=` in it is an address for a router and says nothing); a link that leads nowhere (`dead-link`: `href="#"`, an empty `href`, a `javascript:` href that runs nothing, which is `javascript:` alone or `void(0)`, or a link to a file that is not in the lock's folder). The link rules report only what the address alone proves, because a false ERROR on a page that works costs more than a dead link missed: a file is read only for a relative address in plain letters that ends in `.html`, `.htm` or `.pdf` and stays inside the lock's folder, and its name is compared letter for letter whatever the disk does with capitals; a path from the root (`/pricing`), a path with no extension (`about`, `about/`), any other extension and a name with a percent-escape are a server's business and are not read, a file outside the lock's folder is not read and not reported, and the files that were not read are counted in `manual[]`; a link with its own click listener is a button written as a link and is quiet; a link under a container, a document or a window that listens for clicks is not judged and is counted in `manual[]`, never a finding and never exit 6; on a page whose window listens for `hashchange` or `popstate`, `#` and a fragment are addresses for its router, not judged and counted in `manual[]`, while an empty `href` and a `javascript:` href stay findings there; a link with `role="button"` or `aria-disabled="true"` and a link that is not rendered are not judged as links, a link over http(s) is not followed and no link is pressed. The page's own listeners on its document and window are told from the driver's by the script each was registered from: a page listener registered from code that names no source (a string timer, `new Function`, a script in a `data:` address) is read as the driver's and the links under it are judged, and on a page that leaves no stack to read the driver's listener is read as the page's and its links are not judged; an element with the `hidden` attribute that an author's `display` puts on the page all the same (`hidden-shown`, named at the outermost; `hidden="until-found"` is not judged); something Tab reaches inside a role whose content is read as plain text: a button, tab, switch, checkbox, radio or option (`nested-control`; inside a link or a `<summary>` it is a WARN); an explicit `switch`/`checkbox`/`radio`/`menuitemcheckbox`/`menuitemradio` role with no `aria-checked`, `combobox` with no `aria-expanded`, `slider` with no `aria-valuenow`; a `tab`, `option`, menu item or `treeitem` outside its `tablist`, `listbox`, `menu`/`menubar` or `tree` (`aria-owns` counts); an element that answers a click (a `click` listener or an inline `onclick`, or a control role) while neither it, nor anything inside it, nor a control above it, nor its composite can take keyboard focus; a Tab stop on a control where fewer than 24 px of the viewport change between focused and not focused (two screenshots per stop). Then the pattern pass, on by default: every rendered `tablist`, `radiogroup`, `toolbar`, `tree`, `listbox`, `combobox`, `slider`, `switch`, `checkbox`, `menubar`, `menu` and open dialog with an authored role (a native input is the browser's own and is left alone; at most 40 a page, the rest deferred) is handed to the borrowed checker (`runtime/ui-sdk/testing.js`, UI SDK's `checkPattern`), which presses the pattern's keys and reports where focus and state did not follow; each problem is an ERROR named `pattern-<name>` in the checker's own words. It reads only roles, ARIA, tabindex and focus, so it judges anybody's markup, and a role that only looks like a widget fails it by design; `--no-patterns` leaves the pass out and the report records that. A check that could not run or timed out is deferred (exit 6 when nothing failed). Before anything is driven, the contrast pass judges every text against what is painted behind it (`text-contrast`, WARN): the page is photographed once with every glyph transparent, each text's fill colour (any CSS syntax, its alpha multiplied by every opacity above it) is laid over the pixels under its lines, and the palest tenth decides, at 4.5:1, or 3:1 for text of 24 px or 18.66 px bold; each enabled control's text is judged again with the pointer over it and with focus on it, and a state is reported only where the text passes at rest. Not judged, and said in `manual[]`: the focus indicator, icons, borders, placeholder text, SVG text, gradient-filled text, text outside the rendered frame; a disabled control and `data-operable-ignore` are exempt. The target-size pass (`target-size`, WARN) measures every native control and control role, together with its label: under 24x24 px (44x44 on a page whose `<html>` carries `data-phone-runnable`) it is a finding only when another target lies inside the circle of that diameter centred on it, a full-size neighbour's box or a small neighbour's own circle; a link that is part of a line of text, a form control the browser draws (`appearance` not `none`), a disabled control, an input of two pixels or less and an element that merely answers a click are not judged; one finding per size, with the count. Then the reduced-motion pass reads the live page twice, with no motion preference and with `reduce` (the audit itself opens the page with `reduce`, and hands it back as opened): an element visible in the first read and gone in the second is `reduced-motion-loss` (ERROR, named once at the outermost element that vanished, after waiting up to 2 s for entrance animations that have an end); a running CSS animation whose keyframes move geometry, or a declared transition on a geometry property, of 100 ms or more under `reduce`, or one tied to a scroller, which has no duration in time, is `motion-not-reduced` (WARN, one finding per motion with the number of elements). A fade, a colour transition, `all`, and anything inside `aria-busy`, a status, a progress bar or an alert are not motion here. After the keys, the click pass presses every two-state toggle once with a DOM click (`aria-pressed` or `aria-expanded` on a button, `aria-checked` on a custom switch or checkbox, an unselected tab; never `mixed`, a native checkbox or radio, a real link, a disabled control), reads the attribute again and photographs the page: a state that did not change is `dead-state`, a state that changed while fewer than 24 px of the page did is `invisible-state` (both ERROR); an `aria-pressed` button whose own name, digits aside, changes with the press is `state-in-name` (WARN). A control something else lies over at its centre is not pressed and is deferred, never counted; on a page that repaints by itself between two photographs the visibility question is deferred; a toggle is pressed a second time to put it back; at most 40 are pressed. `--no-patterns` leaves this pass out too, since a screen that is a picture has dead controls by design. Last, the dialog pass opens every dialog a trigger declares (`aria-haspopup="dialog"`, or `aria-controls` / `popovertarget` / `commandfor` naming a `dialog`, `role="dialog"` or `role="alertdialog"`; at most 12) by focusing the trigger and clicking it, and drives the keyboard: `dialog-focus` (ERROR, one finding per fault, at the trigger) when nothing opens, when focus stays outside what opened, when Tab or Shift+Tab leaves a dialog that says `aria-modal="true"` (a native modal is the browser's to keep; a dialog that does not say it is modal may let focus leave), when Escape does not close it, or when focus does not come back to the trigger. After a fault the pass repairs what it can, so each dialog is judged on every point; one that cannot be closed ends the pass and is deferred. `--no-patterns` leaves it out as well. A message area (`aria-live`, `status`, `alert`, `log`) inside a button is `live-in-control` (WARN). A dangling `aria-describedby` or `aria-details` is a WARN (exit 1 only under `--strict`). `data-operable-ignore` opts a subtree out. A page with no control and no id reference, and a Tab walk cut at `--max-stops` (default 80), are INCONCLUSIVE (exit 6); no link makes a run inconclusive, and when links were read and not judged the verdict line says how many and why (`links not judged: N of M`) and the report's `summary.linksNotJudged` carries the count, so a pass that judged no link is not read as a clean page; a page that does not load or never sets `[data-render-ready]` is exit 5. The report keeps `manual[]`: what the audit does not judge (keys inside a disclosure, an accordion or a grid, and inside any widget when the pattern pass is off; where focus goes when something that is closed opens, screen reader output, contrast, any state but the rendered one, listeners attached by delegation, a text caret as a focus indicator, content inside a shadow root or an iframe)
- `ui-sdk.mjs link --lock L` · `ui-sdk.mjs verify [--runtime <dir>]` · `ui-sdk.mjs outdated [--latest <v>]` · `ui-sdk.mjs update [--version <v>] [--from <dir>] [--runtime <dir>]` → the vendored behaviour runtime in `runtime/ui-sdk/`. `link` makes `<lockDir>/ui-sdk` a symlink to it, so a screen loads `ui-sdk/web.js` from the lock's own tree and renders under `render.network: "offline"` (it refuses to replace anything that is not its own link, exit 2); `verify [--package <package.json>]` holds every vendored file to the sha256 in `VENDORED.json` and names each changed, missing or unrecorded file, and fails when `@ui-sdk/react` or `@ui-sdk/core` in `package.json` is not pinned at exactly the vendored version (exit 1); `outdated` compares the vendored version with the registry's latest (exit 1 when they differ; `--latest` gives the answer by hand); `update` rebuilds the folder whole from the two published packages: the loader and one file per component as published, the testing kit bundled into one script, the licence, each component's markup cut from the package's docs, and never `web.css`. Only `outdated` and `update` reach the network, through npm, and only without `--latest` / `--from <dir of the two packages unpacked>`; exit 2 on any setup problem
- `diff.mjs --lock L --screen S` → reads reference + `.render/S.png`, writes diff png + report + triplets
- `probe-blind-spots.mjs --lock L --screen S [--faults <list>] [--json] [--out <dir>]` → runs the real pipeline against a fresh temp copy of `S` once per fault, writes `<lockDir-or---out>/.report/S.blind-spots.json` (§Blind-spot probe)
- `colour-census.mjs --lock L [--screen S]` → reads reference + `.render/S.png`, writes `.report/S.census.json`; `--lock` is required, there is no default path
- `adherence-lint.mjs --lock L [--src <dir>] [--json]` → lints generated source + lock invariants (caps, masks, provenance, the optional `render` policy); raw-hex/css-vars/tokens-only-spacing findings carry a nearest-token or nearest-scale suggestion (raw-hex calibrated in three OKLab bands against the lock's own tokens), `type-scale`/`unreadable-values` widen coverage to typography drift and runtime-built style values the gate can't statically read (both name what they still can't verify, in a SKIP finding and a header comment respectively, rather than reading "clean"). Source read: `.html`, `.css`, `.jsx`, `.tsx`, `.js` and `.ts` under `--src`, the extension matched without regard to case. Every other file there is not read, and one SKIP row of `unreadable-values` says so, so unchecked never reads as clean: each type with its count and its first file, twelve types by name and the rest as one count, a file with no extension and a type the lint has never heard of included. Silence is a closed list: images (`.svg` among them: artwork, not style the lint can hold to a token), fonts, data files and documents (`.json`, `.md`, `.txt`, `.pdf`, `.map`, `.csv`, `.yml`, `.yaml`), module scripts (the four extensions that put an `m` or a `c` before `js` or `ts`: the tools a tree carries beside its screens, so their colours are not judged) and a generated bundle left out by its name (`*.min.js`, `*.preview.html`). A file the provenance receipt holds by hash is named like any other (the hash says it has not changed, not that it was read), and a folder the walk does not enter (a dot folder, `node_modules`, `dist`, `components-fixtures`, a symlinked folder) is outside what the lint was pointed at. In a script file a hex is a finding wherever it stands, except in two places where its position in the syntax says it is copy: the value of a text attribute, of `key` or of `data-testid`, written as one literal on one line on a tag that reads as a tag from its name to its `>`; and the text that directly follows an element's opening tag or directly precedes its closing tag, up to the nearest `<`, `>`, `{` or `}`. Tags pair wherever they are written, in two strings some lines apart too, so such a span is text only if it holds no quote, no backtick, no `;`, no `=` and no `(` (an apostrophe in copy therefore fires); and in both places a value that is nothing but a hex fires (`<Chip>#d81b60</Chip>`, `title="#d81b60"`): that is a colour handed over, not copy. No name and no word excuses a hex, and no character earlier in the file changes how a later line is read: a variable, a default, a field or an object key named `title`, a word before the hex (`Solid #d81b60`), a fragment after a path, a selector string and a private name (`#add`) all fire, as does copy the lint cannot place (a string in an expression, a prop that is not a text attribute, text between two child elements). A false alarm costs one look; a colour that goes silent ships. Inside a utility's arbitrary value an underscore is a space, so `text-[hsl(0_100%_50%)]` is the raw colour it paints, in a class attribute, in a page's class bindings (`:class`, `v-bind:class`, `x-bind:class`, `class:list`) and in script alike. A value is a bracket group right after a `-`, or one at the start of a class token that opens with a property and a colon (`[color:…]`); a selector, a link, an index and a variant are left as written. Not read in an arbitrary value, each for the reason the same text is not read in CSS: `color-mix()` whose colours are keywords (a keyword is read only in a declaration, and a class token is not one), a colour function with a `var()` or a script expression among its channels or as its alpha (not a literal: part of it is not in the source), and a class list in an attribute that is not a class attribute (`data-class`). Every lock-sourced string echoed into a finding (`detail`, `suggestion`, the `file` label, `lint.note`) is sanitized so a lock cannot author a report line. `--json` replaces the human report with NDJSON — one `{"type":"finding", level, section, group, file, line, detail, suggestion}` per finding, then one `{"type":"summary", result, errors, warns, skips, files, html, lock, src, note, sections{…}}` — same information, same order, same exit codes; `--list-sections [--json]` prints the registry (name, group, emitted levels, dynamic sites) without a lock; `--self-test` (exit 0/1) proves registry integrity and JSON/human parity on the golden fixture Four more scales are optional in the lock and, where declared, are held the way `tokens.spacing` is (section `token-scales`, WARN): `tokens.opacity` (a list, 0 to 1; 0 and 1 always allowed), `tokens.blur` (a list in px for `blur()` in `filter` and `backdrop-filter`; 0 always allowed), `tokens.zIndex` (layer role → integer; `auto`, 0, 1 and -1 always allowed, since order inside one component is not a layer) and `tokens.breakpoints` (name → px; a width or inline-size condition of `@media` or `@container`, colon or range syntax; one pixel under a breakpoint is that breakpoint). A family the lock does not declare is not judged, and one SKIP row names every such family. `capture-figma.mjs` derives the four from variables named `opacity|alpha/…`, `blur/…`, `z-index|zindex|z/<role>` and `breakpoint/<name>` (an opacity over 1 and up to 100 is read as a percentage, Figma's own form, and says so; a variable scoped `OPACITY` with no family in its name joins by its scope) and writes them into the three derived files only when the lock holds them: `--opacity-<percent>`, `--blur-<px>`, `--z-<role>` and `--breakpoint-<name>` in `tokens.css`, `opacity`, `blur`, `zIndex` and `screens` in `tailwind.tokens.cjs` (`screens` carries the px, since a media query cannot read a custom property), and four typed groups in `tokens.dtcg.json`. A lock without them derives byte-identical files. A token family enters the schema only with a gate that reads it: sizing roles, states, gradients and chart palettes have none and are not in the schema.
- `lint-negatives.mjs [--manifest <path>] [--only <id>] [--lint <path>] [--json]` (no lock needed) → runs `adherence-lint.mjs --json` (or the script `--lint` names — a test seam) over every `fixtures/lint/<section>/` negative fixture and asserts the declared section fires at the declared level with no finding outside the fixture's owned family (tolerated collateral is counted and named); every `lock`/`src` must resolve inside the manifest's directory; fails if any registered section has neither a fixture nor a reasoned `uncovered` entry (printed every run, never silent); a lint that crashes, exits 2 or ends without its summary line makes the fixture BLOCKED; exit 0 all pass · 1 any fixture or coverage failure · 2 setup/usage or any BLOCKED fixture (2 wins over 1)
- `mutation-run.mjs <list> [--only <name>] [--root <dir>]` (no lock needed) → `<list>` is an ES module beside the tests it proves (in `fixtures/<area>/`, named for its suite with `.mutations` before the module extension; default export `{ target, copy[], test[], mutations[{ name, find, replace, count? }] }`); the runner copies `copy[]` into a temp dir (linking the root's `node_modules`), checks the suite is green there, then plants each break in `target` and runs `test`: exit 0 = every break made the suite fail, 1 = a break SURVIVED (a missing test, or code that does nothing), 2 = could not look (a `find` text that no longer occurs exactly once or `count` times, a break that leaves the target unparseable, a suite already red, an empty list). The working tree is never written. `--root` is a test seam (`fixtures/mutation/`)
- `eval-correction.mjs --tasks T --lock L [--src-context <dir>] --model <id> [--control] [--only <id>] [--suite temptation|neutral|all] [--judge-model <id>] [--judge-passes <n>] [--rounds <n>] [--out <dir>] [--mock <script>]` → the correction-experiment runner (`evals/HARNESS.md`); A/B/C conditions per task, scored on findings from the task's own output file only (path-normalized, no baseline masking, pre-existing task.file is refused as errored), the correction rate itself gated on the pressure actually firing; labeled within-lock/lock-extended/gate-dodge/non-convergent/errored, judged for intent preservation via screenshot pair + majority vote only when there is a correction to judge (pressure fired, the task's `capture` state — `static` | `hover` | `motion` — is one a static render can show, and C's output differs from A's in trimmed content or in rendered pixels; a skipped judge and an unscored judge are two counters, never one, and neither is silently a pass); every row carries a coverage table (Reviewed / Not verified / Not applicable per area) and a rewrite ratio (share of lines not preserved A→C, diagnostic only); a lint result whose `RESULT` line is absent, disagrees with the exit code, or whose counts disagree with the finding lines parsed is a crash that errors the task — on the preflight baseline it stops the run before any model call (exit 1, every task recorded errored); the context copy excludes the eval's own answer key (`evals/`, `gauntlet/`); `--model` required for a real run (one auth preflight before the task loop starts), `--mock <script>` substitutes the `claude` CLI end to end for a free dry run; every `task.file` is validated and its sandbox containment enforced, not merely assumed; writes `<out>/run-<ISO>/results.json` (default `<lockDir>/.eval-correction`) with cost/token/wall-time totals, never the caller's tree otherwise
- `verify.mjs --lock L --check [--screen S]` → runs no gate and writes nothing: says whether each screen's last verdict still stands. Every verify run stores, per screen, `.report/S.verify.json`: the verdict and the hashes of what it was reached on, taken before the gates ran (the lock; the screen's reference image; the gate scripts; and every file under the lock's directory except other screens' pages and reference images, dot directories, `node_modules` and symlinked directories). `--check` hashes the same things now: `FRESH` (a pass that stands), `STALE` (something changed since, each named: the lock, the reference image, the gate scripts, files changed, added or removed), `FAILING` (a fail that stands), `INCONCLUSIVE`, `UNMEASURED` (no verdict on record); exit 0 = every screen FRESH, 1 = a standing verdict is a fail, 6 = anything else. The hashes catch a screen edited after it passed; they are not a signature
- `verify.mjs --lock L [--screen S] [--calibrate]` → full pipeline (the operability gate runs only for a screen with `"operable": true`, and that screen's row then shows `operable=` between `layout=` and `diff=`); `--calibrate` measures the noise floor on the control screen and writes `meta.noiseFloorPct`
- `setup-check.mjs` (no lock needed) → readiness report in two tiers; installs nothing. Core (Node, the packages render, lint and diff load, the pinned Chromium): one missing is `NOT READY`, exit 2, with the exact command that installs it. Optional (`esbuild`, `react` and `react-dom` for component fixtures and `ui-sdk.mjs update`; `ffmpeg`, on PATH or the file `FFMPEG` names, for `motion.mjs export` and `activity.mjs`; `ffprobe`, on PATH or the path or command name in `FFPROBE`, for `activity.mjs`): one missing is an `[absent]` line that says what stops and how to add it, the verdict stays `READY` and names what is not available, exit 0
- `motion.mjs new --lock L --kind film|deck --id <id> [--title] [--format <screen preset>] [--fps]` → copies the skill's filled template (`<lockDir>/templates/motion/<kind>/`) or the engine skeleton (`runtime/motion/templates/<kind>/`) to `<lockDir>/motion/<id>/`, fills `__TITLE__ __W__ __H__ __FPS__` from `formats.json`, maps the `--piece-*` colour and type roles where the lock makes it unambiguous and leaves `--REPLACE-…` otherwise (the css-vars lint fails until the author decides), creates the `<lockDir>/kit` symlink to `runtime/motion/`; exit 0 · 2
- `motion.mjs check --lock L --id <id> [--json] [--every <s>] [--budget-ms <n>]` → the gates in fixed order — loads · offline (a hard gate: inside the lock tree, the engine root, `data:`/`blob:`, or `render.allowHosts`; observed until the page settles, then the piece's own source scanned for absolute URLs; websockets refused and recorded) · fonts (`fontChecks` + the metric probe; exit 4) · pictures (every picture decoded, from the kit's own list; then each `<img>` and `<canvas>` on every rest pose is measured against the content box it is fitted into, recorded when the layout gate draws the pose, so that nothing is drawn before the determinism gate: `object-fit: fill` into a box whose shape is more than 3 % off the picture's, or a flat transform that scales one axis more than 3 % past the other, is stretched, FAIL, and nothing excuses it; `cover` into such a box is cropped, WARN, unless the picture itself carries `data-crop`, which is counted on the line; a bitmap drawn at more than 1.5 times its own pixels, `zoom` and the larger axis of a flat transform included, is soft, WARN; `contain` is never a finding, a vector source is never stretched by a fill or soft, and a source 4 px or less a side is counted, not judged and not one of the measured; a picture under a transform in depth is counted too: its fit is judged, the transform in depth is not read; counted on the line and in the JSON: a `<video>` and a picture on screen at no rest pose, neither measured; named in the limit sentence that ends the line: a zoom or a squash between rest poses, a CSS background image, an `<image>` inside an svg, an `object-fit: none` that cuts a picture, the `rotate` property; when the rest poses could not be drawn the fit is not judged, and the line is SKIP, or FAIL for a picture that did not decode) · tokens (every motion role resolved by name and compared to `tokens.motion`; literal `data-dur` is a finding; SKIP when the lock declares no motion tokens) · lint (`adherence-lint --json` over the piece; a crashed or self-disagreeing lint is exit 2, never a pass; `disclosure-presence` is not evaluated for a piece and says so) · self-time (WARN: the piece's own source reads the clock or a timer) · determinism (byte-equal frames in three orders at every scene's start+0.4 s, midpoint and rest, every pose of a deck, `--every` for a dense probe) · layout (nothing that arrived outside the margin at rest, text included; overlaps WARN) · continuity (film: every frame drawn in turn, a stride past 360 samples, the box of every visible element recorded and read frame to frame — an element whose x, y, width or height steps more than 2 px in one frame and more than three times what it moved in the frames either side is a jump, FAIL; one that appears at full opacity and stays put, or vanishes from full opacity, in one frame is a pop, WARN; a cut window (`meta.scenes[].cutHalf` either side of a scene start), an element arriving or leaving by travel from off the frame, one revealed from under a moving plate, and anything under `data-snap` are never judged; fewer than four samples is SKIP, named inconclusive; deck: SKIP) · reading-time (film, on the piece's own clock: the text of every frame is read, up to 3600 frames; past that it strides, its times become bounds, one sample taken off what the samples prove and one added to the most they allow before either is compared with what a text needs, and it does not pass; the test seam `MOTION_READING_CAP=<n>`, a positive whole number and anything else ignored, makes it stride past n frames instead, so that the sampled path can be proved on a short film: it can only make the gate say less, a WARN or a SKIP and never a pass, and the line names it whenever it is set to a value the gate takes, as the lint line names `MOTION_LINT=<script>`, the seam that runs another script as the lint gate to prove the crashed-lint path; neither is set in normal use; a text block is the text that shares its nearest non-inline ancestor, and a sample counts for it when the text is at 5 % opacity or more, whole on the frame, and still against the sample before or after it, no more than 30 px and 0.3 of opacity a second, so an arrival and an exit are not reading time; a text at rest for less than 0.3 s a word, a word being a run of characters between spaces that holds a letter or a digit, is a finding, WARN, one per distinct text with its words, its time and the time it needs; the same text in two elements adds up; a text an element replaces with another is a text of its own, except that one differing from its replacement only in its digits is a value counting, which is counted on the line and not timed; there is no minimum; a text that is never whole, only passes through a clipping window, is on screen long enough but never at rest, or whose time a stride leaves too close to tell, cannot be timed, and then, as with no text at all, fewer than four samples or a stride, the gate is SKIP and says which, never pass, while a short text beside it still warns; no attribute takes a text out, `data-bleed` included; text inside a picture, a canvas, a video or an inline svg, in a form field or a shadow tree, or written by CSS `content`, is not read, and a script written without spaces counts as one word a sentence; deck: SKIP) · presses and clicker (deck, live) · frame-time (WARN; this machine's number); one line per gate, `RESULT:` line, NDJSON under `--json` (`gate`, pass-through `finding`, `summary`); exit 0 · 1 · 2 · 4 · 5
- `motion.mjs stills --lock L --id <id> [--at …] [--every … --from … --to …] [--only …] [--idle …] [--force]` → rest and mid-entrance frames, strips, contact sheets and a deck handout PDF under `<lockDir>/.motion/<id>/`; refuses on a fonts failure unless `--force` (exit 4)
- `motion.mjs export --lock L --id <id> [--from … --to …] [--audio <file>] [--take latest|<stamp>] [--crf <n>] [--pack] [--out <file>] [--force]` → the MP4 through FFmpeg (silent, with a track, or replaying a recorded take with its voice; bt709 tagged) and, for a deck, `--pack` a portable folder; exit 2 when FFmpeg is absent, 5 when the encoder fails
- `motion.mjs serve --lock L [--port <n>] [--open]` → a loopback-only server for live presentation (presenter window, takes); it hands out only the file types in its own table and only from the lock's folder and the kit's, 404 for anything else (§Files read by path); `motion.mjs --self-test [--manifest <path>] [--json]` → runs `check --json` over `fixtures/motion/manifest.json`; a piece expected to pass accepts a WARN or a SKIP on any gate, and its optional `gates` names the gates whose reading must be exactly the one given; exit 0 all hold · 1 any piece failed · 2 setup or any BLOCKED (2 wins over 1). `MOTION_LINT=<script>` swaps the lint child (a test seam, named on the gate line when set)
- `activity.mjs <clip | frames-dir> [--rate <fps>] [--windows] [--json]` (no lock needed: a recording is not a screen) → the on-screen action of a prototype clip as `[{ t0, t1, u, v, z }]` (seconds, 0..1 of the screen, the scale asked for) on stdout, for a device's `data-zoom`; a folder of numbered frames takes its rate from `clip.json` or `--rate`; `--windows` prints every window's energy, intensity, hot-cell share, centroid and spread; needs ffmpeg and ffprobe on PATH (or `FFMPEG` / `FFPROBE`); exit 0 (segments, or none with a stderr note) · 2 usage, no such input, ffmpeg absent, a frames folder with no rate · 5 ffmpeg failed
- `release-check.mjs [--ban <term>] [--ban-file <path>] [--skip-fresh]` (no lock needed) → publish-readiness sweep; `--ban` (repeatable) and `--ban-file` (one extra banned term per line) extend the brand-leakage list with names the built-in sweep cannot know; lane 1's pattern classes also catch, in Markdown only, prose that cites an agent's private memory or feedback notes as authority and the doubled-article scars a name scrub leaves behind

Path resolution: a screen `url` that is not `http(s)://` or `file://` is a path resolved **relative
to the lock file's directory** (render.mjs converts it to `file://`). A `?query` or `#hash` on such a url
is kept on the navigation and ignored by every path check (render, lint, probe-blind-spots, geometry):
`motion/<id>/index.html?tool&t=12.5` registers a film's rest pose as an ordinary screen. A url with no
path before its `?`/`#` is a setup error (exit 2); a file whose NAME contains `?` or `#` is referenced
as a `file://` url with the character encoded. `referenceImage` and font
`files[]` paths resolve relative to the lock the same way. Output dirs `.render/` and `.report/`
are created next to the lock.

## Browser launch

Every script that opens a page starts the browser through `launch-core.mjs`, and no other file in
`scripts/` calls the browser package's launch. A scan under `fixtures/harness/` holds that and is
proven on planted calls; it reads the spellings it knows, so a launch reached through a computed
name is outside it. The helper passes on only the launch arguments in its own list (the raster
switches `motion.mjs` draws with); any other argument a caller hands it is an error, not a
launch. What the browser is started with is decided by where the page is, read from
the screen's `url` before anything is opened (the list is `targetKind` in `launch-core.mjs`):

- **A local file**: a `file://` URL with no host. Started as it always was: Chromium's own
  sandbox off (what the pinned browser package does when it is not asked) and, in the scripts that
  open lock pages, `--allow-file-access-from-files` (§Determinism invariant 9). A local page is a
  file the person running the script chose; it can read what that person can read.
- **A loopback address**: `http(s)` on the name a machine has for itself or any name under it,
  an address in `127.0.0.0/8`, or `[::1]`. Local too, so the sandbox is off, but it is not a
  file and never gets `--allow-file-access-from-files`.
- **Remote**: everything else, including an address that cannot be parsed, `0.0.0.0`, `[::]`, a
  name that only ends in the letters of the loopback name, a `file://`
  URL that names a host, and any other scheme. It never gets `--allow-file-access-from-files`,
  and the sandbox is asked for. When the browser does not start that way the script exits 5 with
  the browser's first error line, the host (never the rest of the address: a name, a password, a
  path) and the flag below; it never tries again without the sandbox by itself.
- `--accept-no-sandbox` (`render.mjs`, `operability-audit.mjs`) accepts that downgrade for one
  run: only after a sandboxed start has failed, the browser is started without one, a stderr
  `render note:` / `operable note:` line says so, and the record says so. Where the sandbox
  starts, and for a local page, the flag changes nothing. Only the flag, spelled whole, on the
  command line: a variable in the environment or a field of the lock accepts nothing.
- **Where the page lands.** The class is read from the address in the lock, and a page can leave
  it: a loopback server that redirects elsewhere, a script that sends the page away, a window the
  page opens. Both scripts watch the main frame, and the main frame of any window the page
  opens, from before the first request: when one asks for, or arrives at, an address of the
  other class (local or remote), it is closed and the run ends there, exit 5, with one line that
  names the host. The run does not close the browser first (a browser whose page is on its way
  somewhere may never finish closing; the process's end takes the browser along), so
  `operability-audit.mjs` audits no screen after that one. A redirect is seen as the request for
  its next address; that request has left the machine by then, and its page may have begun to
  load in the moment before the close. A window is judged the same way, by the request for its
  address and before that address answers: the browser has not shown the window yet, so there
  is nothing to close, and the run's end takes it along. Only a navigation of a main frame
  counts: a picture, a script, a font or a frame that a page takes from another address is not
  the page leaving.
- **How long the watch lasts.** `render.mjs` looks a last time after its last read of the page,
  before it writes anything: a page that left by then leaves no file. It looks once more when
  the files are written; a page that left in between is exit 5, the files stay, and the line
  says they are of the page before it left (that second look is in the code and no test stages
  the moment it is for: take it as intent, not as a held promise). `operability-audit.mjs` watches until the screen's
  page is closed, which is before its report is written. What a page does after that is not
  seen, and `landed` is where the main frame was at the last look before writing.
- The record is `launch {target: "local"|"remote", sandbox: "on"|"off", fileAccess, accepted, landed}` in
  `.render/S.geometry.json` and `.report/S.operable.json`, written on every run. `accepted` is
  `null`, or the flag with the error it accepted; `landed` is `"file"` or the host the main
  frame was on at the last look before the report was written.
- `operability-audit.mjs` over a lock with screens of more than one kind starts one browser for each kind.
  `verify.mjs` hands no flag on: through it, a remote screen on a machine whose sandbox does not
  start is exit 5. `motion.mjs` and `eval-correction.mjs` open only files they name themselves.
- What this does not cover: only the main frame's own address is held to its class. A frame
  inside a local page, a script, a stylesheet, a picture or a request a script makes may come
  from anywhere and runs in the browser the page was opened in, sandbox off; `render.mjs`
  records or refuses those requests (the `render` policy of invariant 8), `operability-audit.mjs`
  does not look at them. A page that moves between a local file and a loopback address stays in
  its class and is not stopped, and neither is a window it opens on an address of its own class. `sandbox: "on"` means it was asked for and the browser started, the script does not inspect the
  browser's processes; the tests under `fixtures/` start their own browsers on their own
  fixture pages.

## Files read by path

`path-core.mjs` turns a path somebody else wrote (a lock entry, a request to a server) into an open
file, or into the reason there is none. In order: the path is resolved against the folder it must
stay in and refused if it leaves it by its spelling, before the disk is touched, so a refusal
says nothing about what exists outside; both sides are resolved through every link and compared
with `path.relative`, so a link that leads out is refused and a folder named `assets-evil` beside
`assets` is not inside it; the real file's extension, not the requested name's, must be in the
caller's list, so `hero.png` linking to `.env` is refused; the target must be a regular file (a
folder is reported as one, a pipe or a device is never opened); after opening, the descriptor
must be the file the path still names, and the file must be within the caller's size cap. The
caller reads from the descriptor it is handed, never from the path again.

- Used by `motion.mjs serve`, and by the server a packed deck carries (`export --pack` copies the
  helper's source beside the server's): only the types in the server's own table are handed out,
  from the lock's folder and the kit's. A request that leaves the folder, a file of another type,
  a file that changed while it was being opened and a file that is not there all get the same
  answer, 404 with no body: a caller cannot tell what exists from what is refused. Which it was
  is one `serve: refused (<why>)` line on the server's terminal. A listed type is not enough
  for a name that starts with a dot: nothing is handed out whose real place has such a name on
  the way, file or folder, except the server's own `.motion` at the top (stills and takes). A
  take is written only under the served folder: a takes folder or a take file that is a link is
  answered 403 and nothing is written. A request whose `Host` is not the server's own is 421.
  The server sets no size cap (a film's video is large by design), and closes the file when a
  reader hangs up.
- A base folder that is itself a link works: both sides are resolved before they are compared.
- Not closed by this: a folder swapped for a link and swapped back around the instant of
  opening, and a hard link inside the folder to a file outside it (it is a regular file of a
  listed type, wherever its other name lives).
- Readers left as they were, each reading a file the script itself wrote or one it only decodes
  or hashes: the stills `motion.mjs` embeds in its contact sheets, the reference picture
  `diff.mjs` and `colour-census.mjs` decode as a PNG, the fonts and pictures `capture-figma.mjs`
  hashes, and `eval-correction.mjs`'s own check on a task file.

## Plugin-sandbox scripts (`runtime/figma/`)

The Figma MCP is model-side, and its `use_figma` tool runs plain JavaScript inside Figma's plugin
sandbox (top-level `await`, a `return` value, nothing else comes back). `runtime/figma/*.js` are
scripts written for that sandbox: the model pastes a file's text into `use_figma` unchanged, and
what comes back is a fragment in `capture.json`'s own shape (`variableDefs`, `variableScopes`,
`styles`, `components`, `census`, `notes`) to paste beside the other MCP results before
`capture-figma.mjs` runs. They are not CLIs: no exit codes, no flags; the one input a script takes
is a constant on its first lines. Their contract, per script, is `runtime/figma/README.md`.

- **Read-only by contract.** A script reads the document and never writes it: no `create*`,
  `appendChild`, `remove`, `resize`, `set*Async`, `setBoundVariable*`, `setValueForMode`,
  `setProperties`, `import*ByKeyAsync`, `loadFontAsync`, `clone`, `setPluginData`, and no
  assignment to a property of a document object. The plugin-scripts test under `fixtures/capture/` scans
  every script for those members and fails on any, and proves the scan can fail on a planted
  write. The one state a script may change is the viewer's current page
  (`setCurrentPageAsync`, at most once per call), because the Plugin API loads a page's content
  only when it is current.
- **Units travel.** `inventory.js` writes every text style as a `Font(...)` composite with its
  `lineHeight` and `letterSpacing` units inline (`28px`, `-0.5%`), so `capture-figma.mjs` never
  meets the bare value that forces `letterSpacingUnit`; colour variables are written once per
  mode (`<Mode name>/<variable name>`), numbers once, for the collection's default mode; every
  variable's `scopes` go to `variableScopes` under the same key.
- **What they cannot see, said in the output.** `getLocalVariablesAsync` and the `getLocal*StylesAsync`
  calls return the file's own variables and styles only; a consumer file shows a library's tokens
  through its instances, not here. `inventory.js` lists the subscribed library collections it
  can name (`figma.teamLibrary`) under `libraries[]` and says in `notes[]` that their variables
  are not in `variableDefs`: capture those from the library file's own key. A value the sandbox
  cannot express (a gradient paint style, an `AUTO` line height, a boolean or easing variable) is
  counted in `notes[]`, never guessed.
- **Pinned by a mock, not by a file.** The tests run each script under a mock of the Plugin API
  built from its published typings and feed the result to `capture-figma.mjs`; no live Figma file
  is part of the test suite. A live run that disagrees with the mock is a finding against the
  mock first, and the README records the typings version the mock follows.

## Determinism invariants (render.mjs owns these; others assume them)

1. Pinned Chromium: launch the build recorded in `meta.chromiumBuild`; mismatch → exit 2 (setup error), naming both the expected and resolved build and pointing at `setup-check.mjs` — a different build invalidates the noise-floor calibration and every stored reference, so continuing would produce a meaningless diff. Absent `meta.chromiumBuild` is not checked here (nothing to disagree with).
2. Viewport = `captureWidth × captureHeight` at `deviceScaleFactor = dpr`; screenshot `scale: dpr === 1 ? 'css' : 'device'` so output PNG dims === reference PNG dims exactly.
3. Freeze clock + RNG via `addInitScript`; park mouse at bottom-right corner; `caret: 'hide'`.
4. `reducedMotion: 'reduce'`, screenshot `animations: 'disabled'`, and `await document.getAnimations().map(a => a.finish())`.
5. Hide scrollbars (`::-webkit-scrollbar{display:none}`, `scrollbar-width:none`).
6. Wait for `[data-render-ready]` selector (generated pages MUST set it) — never `networkidle`.
7. `await document.fonts.ready`, then assert every `fonts[].fontChecks[]` — fail exit 4 if any is false.
8. Every request that leaves the lock's tree is recorded. Internal = the main document (found through the navigation request and its redirects), `data:`/`blob:`/`about:`, and `file://` paths inside the lock's directory; everything else is external and lands in the geometry's `externalRequests[]` with a stderr `render note:` when non-empty — observation never changes the render. With lock `render.network: "offline"`, an external request to a host not in `render.allowHosts` (bare hostnames) is aborted and the run exits 5 naming the URLs, checked after readiness and again after the screenshot (captured to a buffer, written only when clean), and covering WebSockets and credentialed URLs the route hook never sees. Nothing in a request listener may throw.

9. **Time-driven pieces (`runtime/motion`).** The picture is a function of `t`; the kit sets
   `[data-render-ready]` only in tool mode, after fonts.ready, image decode, `setup` and the requested frame
   have settled two animation frames. Under the harness `Date` is frozen and `Math.random` seeded (3), so a
   piece that reads them reproduces in every tool and export yet may differ live — `motion.mjs check`
   reports it (`self-time`, WARN). For a local page Chromium is launched with `--allow-file-access-from-files`
   by `render.mjs`, `operability-audit.mjs` and `motion.mjs`, because a module import from a `file://` document
   is otherwise refused; the flag has no rendering effect and every file read stays a request under the
   `render` policy (8). A page that is not local never gets it (§Browser launch). `motion.mjs` also
   launches with `--disable-gpu-rasterization --disable-partial-raster` (measured: GPU and partial raster
   move anti-aliased edges between drawing orders) and `reducedMotion: 'no-preference'` (a film is a video;
   the viewer's player owns reduced motion). `render.mjs` keeps 4 unchanged: its stored references were
   captured on its current raster path, and changing that path is a reference-invalidating change.

## Diff invariants (diff.mjs owns these)

- `pixelmatch(ref, img, diff, W, H, { threshold: PIXELMATCH_THRESHOLD (0.1), includeAA: false })`, threshold imported from `pixelmatch-threshold.mjs`. NEVER raise `threshold` to absorb AA — that hides real color drift; AA is handled structurally by `includeAA: false`.
- Masks zero the SAME rects in BOTH buffers before matching. Every mask has a `reason`. Lint enforces `Σ mask area ≤ caps.maxMaskedAreaPct` of the frame.
- A screen declared `notConverged` may carry `ratchet {diffPixels, tolerancePx?, recordedAt, note}`: the recorded best the pixel gate must not regress from. The `passThreshold` remains the target and is still reported as unmet; the ratchet only decides whether the check is red. It exists because a check that is red on every run cannot signal a regression. Re-baseline by hand, with the note saying why, never by script.
- A gate lies three ways: it compares nothing and reports pass (no reference, no thresholds, nothing measured); its metric has a blind spot where the defects actually live (a real comparison that cannot see the class of drift in question); or it is red on every run with no ratchet, so a new regression looks identical to the old known failure and nobody looks again. `contract-guard.mjs --lock`'s `permanently-red` section catches the third: WARN per screen whose last `RED_STREAK_N` (5) recorded runs in `.report/<id>.history.json` all fail the pixel gate with no ratchet declared; `verify.mjs` emits the same notice inline on every run while the streak holds, since history is never pruned.
- A `figIds[]` entry with no `rect` is recorded `no-ground-truth` and skipped by geometry. That is legitimate only when the Figma frame and the DOM box genuinely measure different things, and such an entry MUST carry a `reason` saying so. A rect-less entry without a reason is an anchor someone forgot to fill in, and a gate that silently skips every anchor reports `pass` having compared nothing.
- `referenceSource` (optional, on the screen) records where `referenceImage` itself was exported from: `{ fileKey, nodeId, exportedAt?, note? }`. The lock already pins the CAPTURE to a design-system version; this pins the PNG. Without it, a stale reference and a real drift are indistinguishable — both show up as "the reference disagrees with the tokens" — and the standing rule ("find out which is stale before changing either") has nowhere to start. When the reference and the tokens disagree, `referenceSource` is where you start: resolve `fileKey`/`nodeId` in Figma and compare its current state against what the tokens say. `contract-guard.mjs --lock` WARNs (never errors) on every screen that has a `referenceImage` but no `referenceSource` — most locks predate the field, so this is a visibility gap to close over time, not a blocking gate.
- `globalPct = diffPixels / (W*H − maskedPx)`.
- Tiles: 64×64 grid over the diff buffer; `worstTile` = max per-tile diff density over that tile's unmasked pixels.
- PASS ⇔ `globalPct ≤ screen.passThreshold && worstTile ≤ screen.tileCeiling`.
- Evidence: top-5 worst tiles emitted as triplet crops (`ref/`, `render/`, `diff/` per bbox) + one text line each, classified by geometry result when available ("box matches → color/weight, not layout"). The report also carries a report-level `extent {bbox, centroid, diffPixels, density}` over every unmasked diff pixel in the whole buffer (`null` when there are none), and each `worstRegions[]` entry carries the same shape as `inner`, scoped to that tile, both in absolute device-pixel coordinates. Also reported: `gapPx = diffPixels − floor(passThreshold × (W×H − maskedPx))` (positive = over the line by that many pixels, zero or negative = under) and `recoverable`, the ceiling on any fix idea before it is worked, how many of those pixels the five tiles holding the most diff pixels hold (and as a fraction of `gapPx`), plus, only while failing, the minimum count of ALL differing tiles (not only those five) that would need to be fixed completely to close the gap.
- `colour-census.mjs` catches what `diff.mjs` structurally cannot: `pixelmatch` scores colour distance in YIQ and ignores any difference under `35215 * PIXELMATCH_THRESHOLD^2` (352.15 at threshold 0.1), a uniform per-channel shift of up to ~26 levels is scored as IDENTICAL, on any number of pixels, which is exactly the shape of a design-system version bump. It histograms flat colours on both sides of the SAME masked/unmasked split as `diff.mjs` (masked rects excluded from both, never counted), pairs deficits (colours the reference paints that the render doesn't) against surpluses (colours the render paints that the reference doesn't) by volume, then confirms each pair by a co-located pixel walk so a coincidental histogram match cannot pass for a substitution. A confirmed pair is classified `reported` when `deficitFraction >= --min-deficit` (default 0.25, the reference colour is substantially gone) OR `density >= --min-density` (default 0.25, the wrong pixels are packed densely), otherwise it is filed as `rasterisation` and does not affect the exit code. The size floor `--min` (default 1000 px) is a DEFAULT a new design system re-measures, not a brand fact: on the first production capture, every screen was clean at 1000 px; at 500 px two rasterisation artefacts (a shadow hairline, a gridline the two rasterisers antialias across different rows) were reported as drift; at 250 px antialiasing shades of text started to look like substitutions. Below the floor is the gate pair's blind spot: a wrong colour on under the floor's pixel count, and also under the pixel gate's cutoff, passes both gates silently.

## Blind-spot probe (`probe-blind-spots.mjs`)

Every gate has a blind spot shaped like its metric: a small enough or subtle enough defect can
sit under `passThreshold`/`tileCeiling` and still ship. A capture's blind-spot table is
MEASURED, never written by hand, `probe-blind-spots.mjs` injects a fixed set of faults
(font-family swap, letter-spacing, font-weight, and a +20/+40-per-channel shift of the first
matching `tokens.colors.light` CSS variable) one at a time into a fresh temp copy of a screen,
runs `render.mjs` + `diff.mjs` (and the engine's colour-census script, when one is present in
`scripts/` at run time) against each, and reports
which gate caught it. Requires a screen with a `referenceImage` and thresholds (not `netNew`)
and a lock-relative local `url` (not `http(s)://`/`file://`). Nothing in the caller's tree is
written except `.report/<id>.blind-spots.json` next to the lock (or under `--out <dir>`), every
fault runs against its own copy under `os.tmpdir()`. A fault caught by nothing is a real,
reported blind spot, not a script defect to explain away.

## Threshold caps (lint-enforced on the lock itself)

Defaults (the maintainer may tighten, never loosen past): `caps.maxPassThreshold = { A: 0.002, B1: 0.005, B2: 0.005 }`,
`caps.maxTileCeiling = 0.4`, `caps.maxMaskedAreaPct = 0.15`. A lock whose screen thresholds exceed
its caps FAILS lint (exit 1) — a stubborn screen is fixed, not waved through. All thresholds are
fractions (0–1), not percentages.

## Provenance (capture-figma writes it; adherence-lint verifies it)

`assets/tokens.css`, `assets/tailwind.tokens.cjs` and `assets/tokens.dtcg.json` (W3C Design
Tokens Community Group JSON) are ONE-WAY derivations of the lock's `tokens` section, emitted
next to the lock by capture-figma.mjs. Hand-editing any of them is banned: edit the lock (or
re-capture), then re-derive.

After emitting all three, capture-figma writes a receipt into the lock — its ONE sanctioned
lock write outside capture itself:
`meta.provenance = { generatedAt, lockTokensHash, artifacts: { "<lock-relative path>": "sha256:<hex>" } }`,
where `lockTokensHash` is the sha256 of the serialized `tokens` section at derive time.

When `meta.provenance` is present, adherence-lint re-derives every hash offline: an artifact
hash mismatch, a missing artifact, or a `lockTokensHash` mismatch is an ERROR (someone
hand-edited a derived file, or the lock's tokens drifted after derivation) — each finding
carries `Fix: re-run capture-figma --derive (or re-capture)`. `--derive --lock <path>`
re-emits the artifacts + receipt from an existing lock; no capture bundle needed. A lock
with no `meta.provenance` predates this chain: single WARN, never a hard failure.

At `--derive`, capture-figma ALSO hashes the existing files referenced by `fonts[].files`
and `screens[].referenceImage` into `meta.provenance.artifacts` — the same open map, no
schema change — so a swapped font binary or a replaced reference PNG is caught by the same
offline re-derivation as a hand-edited token file. A `referenceImage` whose file does not
exist yet is skipped silently: net-new screens legally have no reference.

## Three-gate ship ordering (verify.mjs encodes this; SKILL.md teaches it)

1. **Content/compliance gate** (adherence-lint microcopy checks): banned jargon, missing disclosure,
   axis-score floor → blocks regardless of visuals. `⚠ Legal` findings are surfaced, never auto-resolved.
2. **Taste self-critique** (model judgment, SKILL.md): re-weighted 5-dimension review; bottom band → redo.
3. **Geometry + pixel gates** (scripts): structure before pixels; overflow found here is fixed by
   layout slack or a Concise-pass rewrite — NEVER by cutting a mandatory disclosure. The layout
   self-consistency gate (`layout-audit.mjs`) sits between geometry and the pixel diff: it needs no
   reference, so a B2 screen gets a structure verdict too, and it may come back INCONCLUSIVE (exit
   6) rather than pass when it could not measure. A screen the lock declares `"operable": true`
   then takes the operability gate (`operability-audit.mjs`) before the pixel diff: a screen that
   is meant to be used does not ship unless every control has a name, the keyboard reaches and
   sees it, and the keys of its widgets work. A screen that does not declare it is not audited:
   a poster has nothing to operate. The gate does not block the diff.

## Content lock (gate 1 — adherence-lint section `content-lock`)

A screen may declare `lockedStrings`: an ordered array of strings that must each appear
VERBATIM in the screen's visible source text, in the given relative order. This is the
content gate for referenceless/net-new screens: pixel gates only protect screens WITH a
reference image — a net-new screen has nothing to diff against, so its mandated copy
(user-dictated headlines, exact CTA wording, required sequencing) is pinned here instead.
Enforcement sits in gate 1 of the three-gate ordering, beside the other adherence-lint
content checks: absent → no finding (the feature is optional); present and violated (a
string missing, or the relative order broken) → ERROR, blocking regardless of visuals.

**Registering a referenceless screen:** mark it `netNew: true`. That drops the
`referenceImage`/`passThreshold`/`tileCeiling` requirements (schema conditional +
adherence-lint schema-sanity agree). A netNew screen participates in adherence-lint —
content-lock, disclosures, all source-adherence checks — and in render.mjs; the pixel and
geometry gates are NOT defined for it and verify.mjs must not be pointed at it. Gates 1–2
plus visual review carry a netNew screen, and its report says so plainly. If a real
reference later exists, remove `netNew`, add the reference + thresholds, and the full
pipeline applies.

## Forbidden substitutes (adherence-lint section `forbidden-substitutes`)

The lock's optional top-level `forbidden` object (`{ fontFamilies: [...], hexColors: [...] }`)
lists values that must NEVER appear in generated source: plausible substitutes from adjacent
brands — the lookalike font a fallback stack reaches for, the near-miss hex of a neighboring
system's accent. The tokens section says what to use; `forbidden` says what a
convincing-but-wrong output would use — drift the eye forgives and a referenceless screen's
gates never see. Absent → silent; any hit → ERROR.

## Decisions ledger (`decisions[]`)

User mandates and interpretive rulings that shape generation ("balances always masked in
demo shots", "the secondary locale keeps the primary locale's number format") are recorded
in the lock's `decisions[]` as `DEC-*` entries — `{id, date, scope, decision, rationale?,
supersedes?, status}` — never only as prose in reports or skill text. Prose scatters and dies
with the session; the ledger travels with the lock and is re-read by every future pass. A
superseded ruling is marked `status: "deprecated"` with its replacement recorded as a new
entry — deprecate, don't delete: the history of a ruling is part of the ruling. When the new
entry supersedes a named predecessor, say which in `supersedes`.

`status` is one of:

| status | meaning |
|---|---|
| `approved` | in force |
| `provisional` | in force but resting on an assumption not yet confirmed — say which in the rationale |
| `deprecated` | superseded; kept for history |
| `withdrawn` | retracted by the person who made it, not superseded by a replacement |

`provisional` and `withdrawn` are not decoration. A ruling made against a gap in the capture
is provisional until the gap is filled, and saying so is what stops a later pass treating a
guess as settled. A withdrawn ruling differs from a deprecated one: nothing replaced it, and
the record has to show that so the question is understood to be open again.

## Change classes (lock evolution)

Classify every lock change by consumer impact before shipping it:

- **patch** — correction or clarification; no generated output changes behavior.
- **minor** — additive: a new token, screen, signature, decision, or alias that invalidates
  nothing existing.
- **major** — a removed or renamed semantic slot, a changed invariant, or **a changed value
  under the same token name** — that is a behavior change, not a correction: every screen
  generated against the old value silently drifts.

Renames add the new alias BEFORE removing the old name; a deprecated name states its
replacement. Source disappearance is not license to churn: when a captured source vanishes
at re-capture, keep the last verified value with its verification date, lower its
confidence, and never substitute a lookalike (references/spec-capture.md, source lifecycle).

## Loop control (verify.mjs)

≤4 rounds per screen. Keep best-so-far; a fix that worsens `globalPct` is reverted. If two consecutive
rounds improve by < 10% relative, STOP and report — never thin-retry into invention.

## Model-facing rules the scripts assume

- Generated elements mapped to Figma nodes carry `data-fig-id="<figmaNodeId>"`. Figma's own export
  leftovers (`data-node-id`, expiring Figma asset URLs) fail lint (section `export-artifacts`).
- Generated pages set `data-render-ready` on `<html>` (or any element) once fonts/data/layout are settled.
- A page meant to be opened on a real phone (a prototype handed out by link, an installable web
  app) declares it: `<html data-phone-runnable>`. Lint section `phone-runnable` then judges its
  platform layer: faults that are wrong on any phone fail (zoom switched off, a `:hover` rule
  outside `@media (hover: hover)`, `100vh` with no `dvh`/`svh` line (in a CSS rule, or set by a
  utility class such as `h-screen` or `min-h-[100vh]` with no `dvh`/`svh` class for the same
  property on the element; a class the page's own CSS gives that height property is judged as that
  rule; not read: `lvh`, `size-[…]`, `basis-[…]`, an arbitrary property, a prefixed class, a
  class set by script or by a binding, a `style` attribute), no press feedback, a
  `touchmove` listener that prevents default, `user-select: none` or `touch-action: none` on the
  document root, `env(safe-area-inset-*)` without `viewport-fit=cover`, one `theme-color` for two
  colour schemes, `navigator.userAgent`), and a missing baseline line warns. An undeclared page is
  not judged: a deck, a poster or a fixed-width screen in a drawn phone frame is not one. A clean
  run is not proof the page feels native; that is still confirmed on hardware.
- Text slots are typed (`data-slot="button|label|error|…"`) and flex: no fixed widths on text
  containers, ≥2 lines of vertical slack on labels/errors/empty states, `overflow-x-hidden` on `main`.
- Chart regions carry `data-chart="line|bar|legend|…"` — conditional lock signatures (`when:
  "data-chart"`) key off it, so chart rules bind exactly to screens that contain charts.
- All colors/spacing/type via CSS vars from `assets/tokens.css` (derived from the lock). Raw hex
  outside `:root` fails lint, and so does the same colour written as `rgb()`/`rgba()`/`hsl()`/`hsla()`.
  In `.html` the colour scan reads CSS contexts only (`<style>`, inline script, `style=""` and the
  colour attributes such as `fill`/`stroke`/`stop-color`); a hex in prose is copy. Components come from the lock's `componentMap` when the node is mapped.
- A motion piece's `piece.js` imports only from `../../kit/`; entrance durations and curves come by ROLE →
  token NAME (`--motion-<name>`, `--motion-ease-<name>`), never a literal (`data-dur` is a finding when the
  lock has `tokens.motion`); WHEN things happen (`data-at`, scene lengths, beats, cuts) is the piece's own.
- A device on a piece (`runtime/motion/devices.css`) takes its finish, ground, rest tilt and zoom ceiling from
  the lock's `tokens.devices`, derived into `assets/tokens.css` as `--device-*` and mapped by the piece to
  `--piece-device-*` roles; the kit's device sheet names no colour of its own. A recording on a screen is the
  kit's clip (numbered frames by index), never a `<video>`; a zoom is driven from a draw hook (a function of
  film time) and rests measured from layout offsets, never a client rect (references/device-mockups.md).
