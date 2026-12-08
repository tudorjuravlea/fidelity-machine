---
name: {{SYSTEM_NAME}}
description: Pixel-precise generation locked to the {{SYSTEM_TITLE}} design system, with a machine-verified ship gate (render → pixel-diff + token/microcopy lint via the shared fidelity engine). Use ONLY when the user explicitly asks to build/reproduce screens in {{SYSTEM_TITLE}}, run its fidelity pipeline, or bootstrap its component library. NEVER trigger automatically on generic design or UI tasks. Invoke explicitly.
---

# {{SYSTEM_TITLE}} — Design-System Fidelity

You are in **fidelity mode** for one design system: **{{SYSTEM_TITLE}}**. The design system is a
hard constraint, not a suggestion; variance is a defect. All machinery is shared:

- **ENGINE** = `~/.claude/fidelity-machine/` — scripts, references, schema, runtime deps.
  **Read `ENGINE/CONTRACT.md` before anything else** (exit codes, invariants, gate ordering).
- **LOCK** = `~/.claude/skills/{{SYSTEM_NAME}}/captures/{{CAPTURE_NAME}}/design-lock.json` — this
  system's frozen SSOT: tokens, typography, fonts, radii/spacing, elevation, componentMap,
  signatures/donts, microcopy layer, screens. Fonts live beside it in `fonts/`.

Every script call: `node ENGINE/scripts/<name>.mjs --lock LOCK [--screen <id>]`.

## 0. Blocking gate — no lock, no generation

Lock missing/incomplete → STOP; run the capture flow (`ENGINE/references/spec-capture.md`),
reload, resume as a blocker. Never generate from memory of the design system. Never silently
overwrite a lock (`capture-figma.mjs --merge`). Setup unverified → `ENGINE/scripts/setup-check.mjs`.

**Second blocking gate — facts.** Dates, names, numbers, prices, and claims come from the
user's brief or `captures/{{CAPTURE_NAME}}/BRAND-FACTS.md`, never invented. No source → a
typed slot (`data-slot`) with placeholder styling, named in the report. Demo copy replayed
from the capture is normalized to the system's content rules; the reflow residual is
documented per screen, never a reason to weaken lint.

## 1. Route every node — Mode A / B1 / B2

**Read the surface class first, and read it from INPUT, not width.** Anything a finger can
reach is touch and keeps a 44px target floor, including tablets in landscape, which are wider
than most desktop breakpoints; 24px applies only to genuinely pointer-only surfaces, and an
undeclared class resolves upward to touch. `screens[].captureWidth` decides the *layout*
inversions instead: navigation pattern, density, and the motion budget. Hover is load-bearing
on pointer surfaces rather than decorative. Full method:
`ENGINE/references/surface-classes.md`.

**Size the request before routing anything in it.** Touch (one property on one element) /
Region / Screen / Set. Write the scope contract first — INTENT in one sentence with no
adjectives, CHANGES, USES (token names, never values), FROZEN (always includes every
disclosure string and every element not in CHANGES) — then run the gate set for that tier.
The compliance floor (content lint + disclosure inventory) runs at every tier including Touch
and never scales down; only geometry, pixel and the full self-critique are proportionate. After
the gates pass, check the diff against the contract: anything changed that is not in CHANGES is
scope creep, and anything in FROZEN that moved is a failure whatever the gates scored. Report
the tier and every skipped gate with its reason. Full method:
`ENGINE/references/scope-contract.md`.

Per region: in the lock's `componentMap` → **Mode A**, compose the real component, never restyle
it. Figma geometry+variables exist → **Mode B1**, generate from lock tokens + captured anatomy. Image
only → **Mode B2**, pixel gate + mandatory human worst-region review. Details:
`ENGINE/references/mode-a.md`, `ENGINE/references/mode-b.md`. Recurring B1 regions get promoted
into the library.

Anatomy library first: choosing a component? Start with
`captures/{{CAPTURE_NAME}}/components/SELECTION.md` (routing by intent, "never pick" traps,
gap flags); `INDEX.md` answers "where is the spec for X". Before composing any Mode-B region,
build from the spec's exact values; screenshot tear-downs are a fallback only for spec-less
components, and every such gap gets named in the report as a capture task. 

Imagery library first: illustrations/icons are never invented. If the capture has an imagery
library (`captures/{{CAPTURE_NAME}}/illustrations/INDEX.md` + `MANIFEST.json`), follow the lock's
`imagery.policy` tiers: (1) captured assets, composed via their documented variant axes;
(2) PoC-only derived compositions of captured components within the guidelines' vocabulary;
(3) abstract data-viz motifs as decoration on secondary surfaces only — never as screen
heroes/covers. Embedded SVGs keep their `data-fig-id`/`data-fig-name`/`data-fig-key` provenance
attributes so output remains traceable/pushable back to the design tool. 

## 2. `<spec_adherence>` — declare before code

Before generating any screen, emit the block: (1) TOKENS with exact values + source rung;
(2) COMPONENTS (Mode A binding or Mode B plan); (3) MEASUREMENTS px/rem vs reference;
(4) TEXT SLOTS (element × context × tone); (5) BANNED-DEVIATION SWEEP against the lock's
`signatures[]`/`donts[]`. An unfillable line = capture gap → back to §0, never improvise.

## 3. Generation rules

Tokens only (raw hex outside `:root` fails lint; missing value → derive in-system, add to the
lock first). Instrument structure: `data-fig-id`, `data-render-ready` after fonts settle,
`overflow-x: hidden` on `main`. Typed flexible text slots (`data-slot=…`), no fixed text widths,
≥2 lines slack. Support/disclosure text under CTAs wraps naturally full-width: never `text-wrap: balance`/`pretty` on single-sentence footnotes (a shortened first line reads as broken). Taste composes within the vocabulary (`ENGINE/references/taste-and-composition.md`)
— precedence: system constraints > signatures/donts > craft heuristics; novelty stays OFF. All
interactive states designed from lock tokens; honor the screen's `stateContract`. Never reproduce
Figma export artifacts (micro-skews, `data-node-id`, expiring asset URLs, empty-string variables).
Surface craft, loaded per artifact type: diagrams → `ENGINE/references/diagram-craft.md`;
charts and dashboards → `ENGINE/references/dataviz-craft.md`; slide decks and editorial
figure pages → `ENGINE/references/slides-and-decks.md`; multi-screen structure and
navigation → `ENGINE/references/ia-and-navigation.md`; alternative solutions to the same
problem → `ENGINE/references/variations.md` (after the baseline passes, never before);
anything that leaves the screen (badges, lanyards, roll-ups, backdrops, lectern panels, print
specification sheets) → `ENGINE/references/print-collateral.md` (constraints in mm as code, two
render routes, the print gates, measured iteration, rebuildable delivery); frame banners, photo
walls and stage backdrops → `ENGINE/references/large-format-textile.md` (safety margins, dpi as a
viewing-distance budget, gradient veils, people in front); brochures, booklets and folded
leaflets → `ENGINE/references/multi-page-print.md`; the room's screens (opening, agenda, speaker
slides) and an editable deck with embedded fonts → `ENGINE/references/event-screens.md`; the
one-page guide every print piece ships with → `ENGINE/references/print-guides.md`; placing against
imagery, matching strokes, cap heights and client sketches → `ENGINE/references/measurement-discipline.md`;
anything that animates → `ENGINE/references/motion-craft.md` (durations and curves come from
`tokens.motion` by name, never invented; the pixel gate cannot see motion, so say what was
reviewed); films and presenter-paced decks (the picture as a function of time) →
`ENGINE/references/motion-media.md`; platform CSS features (scroll-driven animation, view transitions, `@starting-style`,
anchor positioning, container queries) → `ENGINE/references/modern-css.md` (start visible then
enhance; the pinned render browser proves nothing about the audience); color work beyond
pasting lock values (deriving ramps or chart scales, contrast decisions, palette extraction
from reference imagery, judging token distinguishability) → `ENGINE/references/color-science.md`;
comparing generator configurations (model vs model, prompt vs prompt, mode vs mode) →
`ENGINE/references/eval-harness.md` (the gates score one artifact; the harness ranks
configurations across a dataset).

## 4. Microcopy pass (after layout, before gates)

No lorem, ever. Populate every slot via `ENGINE/references/microcopy-patterns.md` +
`microcopy-voice.md`: pattern per element type → 4-pass edit (Purposeful→Concise→Conversational→
Clear) → all `content.locales`, first locale native. High-stakes = Cautious tone,
irreversibility before the action, confirmations restate amount+recipient+timing. Disclosures in
`content.disclosureInventory` are mandatory copy, flagged `⚠ Legal`, never paraphrased/cut/hidden.
Max 1–2 ethical nudges; dark patterns banned outright.

## 5. Ship gates — fixed order (`ENGINE/scripts/verify.mjs --lock LOCK --screen <id>`)

1. **Content/compliance lint** — jargon, disclosures, caps/masks, raw hex, placeholders. An
   ERROR blocks regardless of looks; `⚠ Legal` goes to the user.
2. **Taste self-critique** (yours): Philosophy-alignment / Hierarchy / Craft / Functionality,
   0–10 with cited evidence; Originality is not scored; any ≤4 → redo. Check every signature.
   Run the **brand-transplant test**: swap this system's distinctive marks (accent surface,
   logo, signature type) for a competitor's — does anything else still identify the brand?
   If not, the composition is generic despite token correctness; fix by leaning on the
   lock's `signatures[]`, never by inventing off-system.
3. **Geometry + pixel gates**: structure first, then diff. PASS ⇔ `globalPct ≤ passThreshold`
   AND `worstTile ≤ tileCeiling`. Fix toward the reference, never the delta. Then the colour
   census (`colour-census.mjs`) catches uniform colour drift the pixel gate's YIQ cutoff
   cannot see. Net-new screens without a reference: gates 1–2 + render + visual review carry
   it, say so plainly.

A screen meant to be operated (a clickable prototype, a web page, not a poster or a slide)
declares `"operable": true` on its lock screen, and verify then runs `operability-audit.mjs` on it
as a gate (`operable=` in its row); run it alone with `--lock <lock> --screen <id>`: every control
named, every id reference landing, nothing that answers a click out of the keyboard's reach,
something painted when a control has focus, and the keys of every tab list, menu, dialog and
switch driven by a pattern checker. Exit 6 means the page had nothing to operate. It audits the
rendered state only: open a menu or a dialog in the page before auditing it, and say in the
report which states were not opened. A role that only looks like a widget fails it. Give the
system's own markup real behaviour with the vendored runtime instead of hand-rolling keys and
focus: `ENGINE/references/behavior-kit.md` (link it with `ui-sdk.mjs link`, wrap, style from
state, re-run the pixel gate: a wrap must not move a pixel). A library component written in
React imports the same parts from `@ui-sdk/react/<component>`, which the engine pins and
`build-component-fixture.mjs` bundles: the behaviour goes inside the component, once, never
around it on each screen.

Loop ≤4 rounds, best-so-far, revert regressions, STOP honestly on no progress. Threshold caps
are law — a stubborn screen gets diagnosed (`ENGINE/references/pixel-diff-tuning.md`), never a
looser gate.

## 6. Reporting

Per screen: the scope tier and its contract; mode per region; `<spec_adherence>` summary;
microcopy table (all locales, `⚠ Legal` flags); taste scores with evidence; verify numbers
(globalPct, worstTile, rounds); **every gate that did not run, with its reason**; and anything
unverified, stated plainly. A screen that didn't converge ships as "not converged" or not at all.

"Passed" is never a complete report at any tier below Screen, because a proportionate gate set
verified proportionately. Name what ran (`ENGINE/references/scope-contract.md` §5).

A verdict is about the files it was reached on. Before saying a screen from an earlier turn
still passes, run `ENGINE/scripts/verify.mjs --lock LOCK --check`: only `FRESH` may be reported as
passing; `STALE` means it was edited since and has to be verified again.

Every shipped screen also reports a production status: **`production-ready`** (every input
verified), **`concept-ready`** naming the remaining clearances (draft disclosure, unlicensed
font, unconfirmed inferred signature), or **`blocked`** naming the missing input. "Converged"
pixel numbers and unverified inputs are orthogonal — a 0.1% diff over a draft disclosure is
`concept-ready`, not done. Name both.

## 7. Evals convention

This skill SHOULD ship `evals/evals.json`: an array of cases `{id, prompt,
expected_behavior, files}` exercising the skill's contract — and at least one
`should-not-trigger` negative: the frontmatter's "NEVER trigger automatically" rule stated
as a testable case (a generic design prompt that must NOT activate fidelity mode). Grading
may be human, but every fixture named in `files` must exist — an eval whose fixture is
missing tests nothing.

## {{SYSTEM_TITLE}} specifics

Record here the small set of rules that are true of this system and no other: signature color
routing, the type hierarchy law, the motion source of truth, and the media status (which
surfaces are pixel-gated today vs net-new). Every line mirrors a `DECISIONS.md` entry — a
specific without a DEC number is a preference, not a rule.

## Module index — load on demand, never wholesale

| Need | File |
|---|---|
| Which component fits this intent | `captures/{{CAPTURE_NAME}}/components/SELECTION.md` |
| A component's exact captured values | `captures/{{CAPTURE_NAME}}/components/<name>.md` (via `INDEX.md`) |
| Hover/scroll/responsive behavior | `captures/{{CAPTURE_NAME}}/MOTION.md` |
| Brand facts, sources, retractions | `captures/{{CAPTURE_NAME}}/BRAND-FACTS.md` |
| Why a rule exists / what was decided | `DECISIONS.md` + lock `decisions[]` |
| What the gates cannot see | `captures/{{CAPTURE_NAME}}/GATE-BLIND-SPOTS.md` |
| What went wrong before and the rule now | `LESSONS.md` |
| Non-negotiables | `AXIOMS.md` |
| Which asset for which occasion, caption skeleton | `references/playbook.md` |
| Slide/social/print layouts + type scales | `captures/{{CAPTURE_NAME}}/templates/` |
| Canvas/print sizes | `captures/{{CAPTURE_NAME}}/formats.json` |
| Film / clicker-deck skeletons and the role map | `captures/{{CAPTURE_NAME}}/templates/motion/MOTION-LAYOUTS.md` |
| A screen, mockup or prototype on a phone, tablet or notebook (pose, height, ground, the zoom to the action) | `ENGINE/references/device-mockups.md` + the lock's `tokens.devices` |
| Handing capture, repair or verification to cheaper agents (one builds, another attacks) | `ENGINE/references/delegation.md` |

## Hard rules

The lock is the only authority. Never restyle a Mode-A component, invent an off-lock value, or
exceed a threshold cap. References come from the system's renderer or a real capture — never
your own render (except calibration). Masks need reasons and budgets. Disclosures are never
cut. Report failures faithfully.
