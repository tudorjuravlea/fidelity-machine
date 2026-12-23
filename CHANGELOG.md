# Changelog

All notable changes to fidelity-machine are documented here. Versioning follows semver;
lock-impacting changes are classified per CONTRACT.md §Change classes.

## Unreleased

### Added
- **Six faults a rendered page can carry that no gate named.** `operability-audit.mjs`:
  `hidden-shown` (ERROR, an element with the `hidden` attribute that an author's `display` puts
  on the page), `nested-control` (something Tab reaches inside a button, tab, switch, checkbox,
  radio or option: ERROR; inside a link or a `<summary>`: WARN), `live-in-control` (WARN, a
  message area inside a button) and `state-in-name` (WARN, an `aria-pressed` button whose name
  changes too, so "Unmute, pressed" says the state twice). `layout-audit.mjs`: `icon-squeezed`
  (an icon in a flex row that a long label squeezed, to nothing if need be, whatever width it
  declares: ERROR at zero, WARN past 1 px) and `icon-missing` (ERROR, a `<use>` that names an id
  nothing on the page has). Fixtures and planted breaks for each. A screen that passed and
  carries one of the ERRORs now fails its gate; no lock changes. Ideas checked against
  modern-web-guidance (Apache-2.0, github.com/GoogleChrome/modern-web-guidance); code our own.
- **Compare a component across screens before measuring it** (`references/spec-capture.md`,
  fallback B2). A capture from images of a live product now starts with one sheet per kind of
  component, every occurrence side by side, so a drifted product does not have the version on its
  first screen frozen as the system. Versions of one component with different values are kept, and
  the choice is a `decisions[]` entry. Guidance only; no script or lock change.
- **Story decks, plain words, no stub lines, and the before/after journey**
  (`references/slides-and-decks.md`). A deck that explains how something came to be follows
  an arc (the pain, the goals, what was done, the turn, how it works now, the audience's
  turn); every decision carries its why and what would have happened without it; facts come
  from the record and win over the presenter's memory, and anything illustrative is reported
  as such. Wrapped text may not leave a line under half the block's widest line, measured in
  the rendered page per format. A change in a way of working is drawn as two journeys on one
  column grid, one lane per actor, with the lane of the work that disappeared kept and
  labelled. The workflow gains multi-format decks from one source and the self-contained HTML
  handout. Learned on a 30-slide deck built in two formats, where each of these was asked for
  by the presenter after a draft got it wrong.
- **`capture-url.mjs` reads the design tokens a live page declares, and carries only the ones
  the page itself agrees with** (rung 3 of the capture ladder gets a script for declared
  values). `node scripts/capture-url.mjs --url <address> --out <capture.json>` opens the one
  page named, keeps the stylesheets its main frame loaded and its `<style>` elements, and hands
  those texts to `capture-code.mjs`, so one reader and one set of rules decide what a declared
  token is. Then it asks the page: for every key the text gave, the root element's computed
  value must be the declared one, a dark colour with the page told to prefer dark. A value the
  page computes otherwise is listed with both values and not carried. Measured on a public
  site whose stylesheet declares each colour twice, a hex and, under `@supports`, a `lab()`
  value: the text alone gave the hex for 286 keys and the page used the other; none was
  carried. The page is held to the host it was named by: the browser holds every document
  request, each hop of a redirect included, and one that names another host ends the run with
  exit 5 before it is sent. A page that is not local is opened sandboxed or not at all
  (`launch-core.mjs`). The address is recorded as origin and path, never with its query. What
  `--carry-live` is the one way past that rule: where the text declares a fallback for the
  root and a newer notation for the root under an `@supports` the browser meets, and the
  page computes the newer one, it is taken, listed in `urlCapture.live.fromPage` and counted
  on the terminal. It takes nothing the text declares under a class or an attribute, no dark
  key and nothing declared under any other rule (CONTRACT.md names the one limit left): six
  review rounds showed wider forms of the flag filling one theme with
  another and carrying one frame of an animation.
  A review that attacked the first
  version held the host guard and broke what was around it; each is now a test: a page could
  keep the run past its timeout (a busy loop, a stylesheet that never ends), end it with exit
  1 and a stack trace (dialogs without end), put terminal control characters on the terminal,
  answer the live check itself by replacing `getComputedStyle`, and make a move to another
  page of its own host an error on some runs and not others. The script now asks the page in
  a script world of its own, holds the clock outside the page, reads the document that is
  there at the end, and writes the bundle only to a name nothing is at. What it does not do:
  read a site that declares no custom properties (exit 6; its painted colours and type are
  still read by a person or a model), read a sheet built in script, or look at any element
  but the root. CONTRACT.md §Invocation contract, SECURITY.md.

### Changed
- **A page that is not local is opened sandboxed or not at all, and the motion server hands out
  listed file types only.** Measured first: the pinned browser package starts Chromium with its
  sandbox off unless asked, every script asked for nothing, and `render.mjs` and
  `operability-audit.mjs` take a screen `url` that may be `http(s)://`. (The other half of the
  worry was smaller than it looked: `--allow-file-access-from-files` gives an `http` page no
  way to a local file, with or without it; it matters for a `file://` page, which can read any
  file.) Every script now starts the browser through one helper, `scripts/launch-core.mjs`. A
  local file or a loopback address is started exactly as before. Any other page gets the sandbox
  and never the file-access argument; if the browser does not start sandboxed the script exits 5
  and says why, and `--accept-no-sandbox` (both scripts) lets that one run go on, said on the
  terminal and written to the new `launch` record in the geometry and operability reports.
  `verify.mjs` does not hand the flag on. Separately, `scripts/path-core.mjs` turns a path
  somebody else wrote into an open file: contained by its real location, of a listed type by its
  real name, a regular file, the same file after opening as before. `motion.mjs serve`, and the
  server a packed deck carries, read through it, so `/.env` and a picture's name linking to one
  are now answered like a missing file (404, the reason on the server's terminal) where they
  were handed out as bytes; containment itself already held. The same answer goes to any name
  that starts with a dot, or sits under a folder that does, whatever its type; a take is not
  written through a link; a reader that hangs up no longer leaves the file open. The table gains
  `.vtt`, `.srt`, `.mov`, `.m4v`, `.ogg`, `.ogv`, `.opus`, `.aac`, `.flac` and `.ico`.
  Not served, by decision: `.map`, `.glb`, `.gltf`, `.csv`, `.xml`, `.webmanifest`, `.cjs` and
  any type the table does not list (a piece that needs one adds it to the table, with a reason).
  A page on a loopback address no longer gets the file-access argument (it is not a file), the
  helper passes on only the launch arguments it lists, and a page whose main frame leaves its
  class after it was opened (a loopback address that redirects to another host), or that opens
  a window on an address of the other class, is closed and the run ends at once with exit 5,
  without waiting for the browser to close (that wait could last for ever); a window is judged
  by the request for its address, before that address answers; the report's
  `launch` record says where the page `landed`. What that does
  not hold (frames, scripts and requests inside a local page) is said in CONTRACT.md §Browser
  launch and SECURITY.md. `release-check.mjs` now keeps the loopback names and a host somebody
  owns as two classes: the files that may spell the first are not excused from the second.
  CONTRACT.md
  has §Browser launch and §Files read by path; SECURITY.md says what a remote screen and the
  flag mean. Every planted break is caught, and CI runs the lists.
  **On real work (read-only):** 62 trees with screens, 6 with motion pieces, 63 pieces and 130
  files under them: 2 files are of a type the server no longer hands out, neither is loaded by
  a page, and no piece's source names a local file outside the table. Nothing to fix.

### Fixed
- **Motion tied to scrolling passed both motion checks.** It has no duration in time, and both
  looked for one: `motion-not-reduced` read "100%" as zero and the source lint looked for `ms` or
  `s`. Both now name it when nothing stops it under `prefers-reduced-motion`.
- **`references/modern-css.md` says where each feature fails**, not only what it replaces, its
  scroll example keeps still for a reader who asked for less motion, and
  `references/microcopy-a11y-i18n.md` no longer prescribes `overflow-x-hidden` on `main`, which
  hid the overflow it was meant to answer.
- **Every system checks out the same line endings** (`.gitattributes`, `fixtures/docs/line-endings.test.mjs`).
  Git on Windows rewrote them, so two fault-injection anchors in `contract-guard.mjs` were not found
  and the vendored runtime no longer matched its recorded hashes. That is why the experimental Windows
  job failed. `release-check.mjs` admits the new file. Windows stays experimental.
- **Four holes in what `adherence-lint.mjs` reads from source**: false alarms on copy in a script
  file, a colour a utility class hides, a file skipped without a word, and a phone height set by a
  class. One rule runs through all four: a false alarm costs a person one look and a colour that
  goes silent ships, so the lint is quiet only where the syntax proves there is nothing to judge.
  **A hex in a script file is quiet in two positions, and fires everywhere else.** In `.js`,
  `.jsx`, `.tsx` and `.ts` every hex-looking string was a raw colour: `aria-label="Issue #feed12"`,
  the text `Ticket #1234` between tags, a `key`, a test id. A hex is now copy in the value of a
  text attribute, of `key` or of `data-testid`, written as one literal on one line on a tag; and
  in the text right after an element's opening tag or right before its closing tag. Text holds
  no quote, backtick, `;`, `=` or `(`: a span with one of them is code, so two tags written in
  strings excuse nothing between them, and copy with an apostrophe in it fires. A value that is
  nothing but a hex (`<Chip>#d81b60</Chip>`, `title="#d81b60"`) is a colour handed over and
  fires. Nothing else is excused: a variable, a default, a field or an object key named `title`, a word before the
  hex, a fragment after a path, a selector string and a private name (`#add`) fire, and no quote
  or backtick earlier in the file changes how a later line is read. `.html` and `.css` are read
  as before.
  **An underscore inside a utility's arbitrary value is a space.** `text-[hsl(0_100%_50%)]`,
  `ring-[rgb(1_2_3)]` and `border-[oklch(0.7_0.2_30)]`, with or without an alpha part, and a hex
  or a function beside an underscore in a list (`shadow-[0_1px_#0a0b0d_inset]`) are the raw
  colours they paint, in a class attribute, in a page's class bindings and in script. A value is
  a bracket group right after a `-`, or one at the start of a class token that opens with a
  property; a selector, a link and an index stay as written. The finding quotes the value as it
  is written. Not read, as in CSS: `color-mix()` of keywords, and a function with `var()` or a
  script expression among its parts.
  **`.ts` is read, and what is not read is said.** A `theme.ts` of raw hex was never opened; it is
  now read by the script rules. Extensions are matched without regard to case. Every other file
  under `--src` is named in one SKIP row of `unreadable-values`, each type with its count and
  first file, twelve types by name and the rest counted, so unchecked no longer reads as clean
  and a type the lint has never heard of is not silent. The closed list of silence: images
  (`.svg` among them), fonts, data files and documents, module scripts (a tree's tooling) and
  generated bundles. A file the provenance receipt holds by hash is named like any other.
  **The `phone-runnable` 100vh rule reads utility classes.** On a declared page, `h-screen`,
  `min-h-screen`, `max-h-screen` and an arbitrary value that holds `100vh` (also behind a type
  hint, a variant or an important mark), with no `dvh` or `svh` class for the same property on
  the element, is the same error as the CSS line. A class the page's own CSS gives that height
  property is judged as that rule, once; a rule that names the class and sets something else
  excuses nothing.
  **Changes a verdict:** a tree whose only raw colours were written with underscores or lived in
  a `.ts` file, and a declared phone page sized with `h-screen`, now fail where they passed. A
  tree that failed only on copy in one of the two quiet positions now passes.
  `release-check.mjs` admits `.tsx` and `.ts` under `fixtures/lint/` only (the new fixtures are
  those file types); anywhere else they are refused as before.
  **Proof:** five suites under `fixtures/lint/` (21, 39, 19 and 3 cases, and 12 more in the
  phone-runnable one), three of them with a timed case; planted breaks 26 of 26, 42 of 42, 34 of
  34, 32 of 32 and 8 of 8, among them one each that puts back a name, a word, a stray backtick,
  a pair of tags in strings and a bare hex hiding a colour, and a tag scan that runs to the end
  of the file; eleven more negative fixtures (45), the first in `.tsx` and `.ts`. On a corpus
  of 138 real colours in script, 129 fired before and 136 fire now, none lost (the two that stay
  silent are in a comment and in a file type that is now named); of 76 strings that are not
  colours, 57 fired before and 48 fire now. A file of 30,000 lines that each open a tag and
  never close it is read in half a second.
  **On real work (read-only):** 62 trees, 839 files read, 716 of them pages. 53 new raw-colour
  findings, all in one tree: 97 colour functions behind an underscore on 24 pages that no
  scanner saw, each a real raw colour. No finding gone, no false positive, no verdict changed
  (that tree already failed). 4 trees get the unread-file row, for five types that are not
  screen source (a design tool's file, an archive, a script in another language, a log, a
  backup copy). None of the trees holds a `.ts`, `.tsx` or `.jsx` file and none declares a
  phone-runnable page: those three rules stand on their fixtures and have not met real work.
- **The known gap of the vendored UI runtime is pinned in both module orders** (a test that
  failed once on a Linux runner and passed on re-run). A `ui-*` control inside `ui-field` takes
  the field's label only when the control's module was loaded before the field's, and the
  runtime's loader leaves that order to a race, so the one fixture page came out unnamed on
  almost every load and named on the rest. Two pages now write one order down each, with a
  test for each and a planted break that turns the order round (1 of 1 caught).
  `references/behavior-kit.md` says the gap is order-dependent, covers any `ui-*` control and
  not only a radio group, and that a control named with `aria-labelledby` is named in both
  orders. No script changes.

### Added
- **Two motion checks: reading time, and the fit of pictures** (`motion.mjs check`).
  A new gate, `reading-time` (film), holds the rule `references/motion-media.md` already
  states: reading costs about 0.3 s a word on top of a line's arrival. The text of every
  frame is read (up to 3600 frames; a longer film is sampled, its times become bounds, and
  the gate then cannot pass: a sampled time is one sample loose either way, so one sample is
  taken off it before it is called enough and added before it is called short, and a text
  in between is named as not judged). Every text block is timed on the piece's own clock, and a
  sample counts only while the text is present, whole on the frame and at rest, so an
  entrance, an exit and a text half off the frame are not reading time. A text at rest for
  less than its words need is one WARN with its words, its seconds and the seconds it needs.
  The same text in two elements is one text. A text an element replaces with another is a
  text of its own, so captions swapped inside one element are each timed; the one exception
  is a text that differs from its replacement only in its digits (a counter), which is timed
  at the value it lands on, and the line counts the values it passed. There is no minimum,
  because the reference gives none. Whatever could not be judged makes the gate SKIP and say
  what, never pass: a text never whole, only passing through a clipping window or never at
  rest, no text at all, too few samples, a film sampled with a stride; a short text beside
  it still warns. No attribute takes a text out of the count. A deck is SKIP, since a pose
  holds until the press.
  The `pictures` gate, which until now only asked whether every picture decoded, also
  measures each `<img>` and `<canvas>` at every rest pose against the box it is fitted into.
  Stretched to another shape (`object-fit: fill` with shapes more than 3 % apart, or a flat
  transform that scales one axis more than 3 % past the other) is a FAIL that nothing
  excuses; cut by `cover` is a WARN unless the picture itself says `data-crop`; a bitmap
  drawn past 1.5 times its own pixels is a WARN. `contain` is not a finding, a vector source
  is neither stretched by a fill nor soft, and a source 4 px or less a side (a rule, a
  swatch) is counted, not judged and not one of the measured. A picture under a transform in
  depth is counted on the line and in the JSON: its fit is judged, the tilt is not read. Each
  of the two lines ends with a sentence naming what its gate cannot see. The numbers are named constants in
  `scripts/continuity-core.mjs`, each with the measurements behind it. The pictures are
  recorded while the layout gate draws the rest poses: nothing is drawn before the
  determinism gate, which would hide a transition that runs once. When the rest poses cannot
  be drawn, the fit is SKIP (FAIL for a picture that did not decode), not pass.
  **What changes for a piece:** one with a stretched or squashed picture passed `check` and
  now fails it (exit 1); every `check` prints one more line, `reading-time`, also under
  `--json`; a piece that throws while its rest poses are drawn reads `pictures` as SKIP
  where it read pass. `data-bleed` means what it meant. `stills` and `export` refuse as
  before (a picture that did not decode), not on fit. A SKIP on `reading-time` means not
  judged; like a WARN it leaves the exit at 0.
  **In the self-test:** a piece expected to pass accepts a WARN or a SKIP on any gate, so a
  row can now name, under `gates`, the readings that must be exact; the three goldens pin
  `pictures`, `determinism` and `reading-time`.
  **In the fixtures:** the golden film's opening scene is twelve beats, not seven, because
  its own last two lines broke the rule (eight and seven words at rest for about a second);
  the devices golden says two of its ledes in fewer words for the same reason and declares
  its tablet's crop. Seven new pieces (a short line, a text that cannot be timed, a
  stretched, a cropped and a soft picture, a transition that runs once, and the known gap
  below) make 27 in the manifest.
  **Known gap, not fixed here:** the `continuity` gate can call the kit's own `block`
  entrance a pop when nothing is wrong, depending on where the entrance falls among the
  frames. On the golden film it is quiet with the opening scene at 7 or 12 beats and warns
  at 8, 9, 10, 11, 13 and 14 (at 9, 10 and 13 even with every frame drawn), so the golden's
  length is load-bearing. The piece `continuity-known-gap-block-entrance` pins the false
  WARN at 10 beats; a fix turns that row red and removes it.
  **Proof:** under `fixtures/motion/`, the reading-time suite (54 cases), the picture-fit
  suite (41 cases) and the call-sites suite (14 cases, on real pieces and on three it makes
  itself: pictures the gate counts and does not judge, a piece that throws after its first
  frames, and a film read through a cap of 207 frames); planted breaks caught: 59 in the
  judges and recorder of reading time, 74 in those of picture fit, 32 where the script calls
  them. The sampled path is reached through a test seam, `MOTION_READING_CAP=<n>`, which the
  line names when it is set; the gate's own cap of 3600 is met by no fixture.
  **Cost:** a film is now drawn in full twice, once for `continuity` and once for
  `reading-time` (up to 3600 draws); what that adds to a `check` was not timed.
  **On real work (read-only, on a copy):** 1 tree, 4 films. 12 pictures measured: 0 stretched, 0 cropped,
  0 soft, 0 on a tiny source. 35 texts: 0 short; 8 not timed, all the digits of one counting
  drum, read as passing through a window, so that film's line is SKIP and the other three pass;
  69 values counted through. Determinism passes on all 4 and continuity reads as it did.
  The thresholds (3 %, 1.5 times, 4 px, 30 px and 0.3 of opacity a second, 5 % opacity)
  have met no true positive on real work, and no real film past 3600 frames.
  **It cannot see:** text inside a picture, a canvas, a video or an inline svg, in a form
  field or a shadow tree, or written by CSS `content`; a script written without spaces (a
  sentence counts as one word); a plate painted over a text; which line is the call to
  action, so its two quiet seconds are not judged; how much there is to read when several
  texts are up at once (each text is timed alone); a line that enters and leaves through
  its own mask (read as passing through a window, not timed); a `<video>`; a zoom or a
  squash between two rest poses; a transform in depth; a CSS background image; an svg
  `<image>`; a picture on screen at no rest pose; a picture that `object-fit: none` cuts;
  the `rotate` property among other transforms (a quarter turn between two unequal scales
  can be misread as a squash, or hide one).
- **`capture-code.mjs` reads the design tokens a codebase declares, as text** (rung 2 of the
  capture ladder gets its script). `node scripts/capture-code.mjs --root <dir> --out
  <capture.json>` takes CSS custom properties with the scope each was declared in (`:root`,
  `html`, `:host`, `.dark`, `[data-theme=…]`, `@media (prefers-color-scheme: dark)`,
  Tailwind v4 `@theme`), top-level SCSS and Less variables that are one reference or a plain
  value, and `*.tokens.json` files, and writes the bundle `capture-figma.mjs --input`
  already takes, with a `codeCapture` section that gives every declaration its file, line,
  scope and tier (a literal is measured, a resolved alias is derived and carries its chain).
  It runs nothing it reads: JavaScript and TypeScript theme configs are listed as present and
  not read, and a test scans the script for the spellings that load or run code, reach the
  network or read the environment. Its rule is that a value is carried only when the text
  alone decides it, and that everything else it read is listed with the reason. A name
  declared with two values anywhere in a scheme is not settled: none of its declarations is
  carried and nothing that refers to it is, and no order, layer or file is weighed. A value
  is carried into a family only when the whole of it is that family's notation, so a named
  colour, a bare channel list, a preprocessor expression, a rem length and a font stack are
  listed, not carried. A light value that would differ in the dark scheme through an alias
  is not copied into dark. A reference that cannot be resolved has no value (never an empty
  string, never its fallback), and a cycle is reported. Every bound is stated in the bundle
  and tested at its edge; a token file is measured for nesting before it is parsed, so one
  nested 150,000 deep is set aside at once, and no path over the name bound is kept or
  built, so long names over many leaves cost what the file's size costs; a key written twice
  in one object of a token file is listed and nothing under it is carried, where the last of
  the two used to be carried without a word; a bound that stops the read gives exit 6 and a bundle with no
  `variableDefs`, which `capture-figma.mjs` refuses. The script has no exit 1: an `--out` it
  cannot use and an error it did not expect are one line and exit 2. It follows no symlink
  under the root, skips `node_modules`, build output and dot-folders, and writes nothing
  inside the tree it reads.
  `capture-figma.mjs` changes in one way: before it writes a lock or a derived file, on a
  capture and on `--derive`, it refuses with exit 2, naming the place, what it used to write
  as it stood. A token value or slot name that could break out of its declaration in
  `tokens.css` (a control character or a line break, `;`, a brace, `<`, `>`, a backslash,
  `/*`, an open string or bracket). A token family or value that is not of the shape the
  schema gives it: a list where an object belongs used to be written as it stood, and a
  `spacing` object or a role that is `null` used to end in a stack trace. `*/`, `<`, a
  control character or a line break in the lock's name, capture date or file path, which sit
  in the comment at the top of `tokens.css` and `tailwind.tokens.cjs`: in the second, a
  comment that was ended ran as JavaScript when the file was required. A `fonts` entry that
  could break out of the `@font-face` rule `build-component-fixture.mjs` writes from it. A
  refused capture no longer leaves an empty `assets` folder behind. Known narrowing: a font
  family written with a CSS escape (`Font\ Awesome\ 6`) was written before and is refused
  now; write the name itself (`Font Awesome 6`) and it is quoted. The lock and its schema
  are unchanged, and the golden lock derives the same bytes. The round trip from a tree into a schema-valid lock,
  with every key landed, is a test. Planted breaks: 212 of 212 caught for the reader, in
  four lists, and 86 of 86 for the refusal; the five lists run in a CI job of their own
  (`capture-breaks`, Ubuntu, one list to a matrix entry) and their tests stay in the static
  gates. `references/spec-capture.md` gains the route, CONTRACT.md the
  invocation.
  On real work: 122 roots read and none written into (a folder and its parent are both
  roots, so the sums below count some files more than once); 68 gave a bundle and 54
  exited 6. 21,505 declarations in 258 stylesheet reads became 9,521 lock slots, and all 68
  bundles derive a lock through `capture-figma.mjs` with no warning. 1,031 declarations were
  left unresolved, 625 slots were conflicts, 1,690 declarations were unclassified, 2,170 sat
  in a scope a lock does not hold, 88 light values were not copied into dark, and 2 theme
  configs were present and not read. A root that holds more than one system gives
  conflicts, not a capture. Every declaration read was a CSS
  custom property, so the SCSS, Less and token-file readers are proven on fixtures only. Of
  the 54 roots that gave nothing, 14 keep their tokens in a `<style>` block of a page, which
  this reader names and does not read. With the refusal in place, 74 locks were derived
  again in scratch copies: none is newly refused, and each one that derived before derives
  the same bytes.
- **Operability audit: a link that leads nowhere** (`scripts/operability-core.mjs`; rule
  `dead-link`, ERROR, and `broken-reference` for a place on the same page; class: additive). A
  link is judged by its address and never pressed, and only where the address alone proves it
  leads nowhere: a false ERROR on a page that works costs more than a dead link missed.
  `href="#"`, an empty `href` and a `javascript:` href that runs nothing (`javascript:` alone,
  or `void(0)`) are `dead-link`. So is a link to a file that is not in the lock's folder, read
  only for a relative address in plain letters that ends in `.html`, `.htm` or `.pdf` and
  stays inside that folder, its name compared letter for letter whatever the disk does with
  capitals; a path from the root, a path with no extension, a folder and a file outside the
  lock's folder are a server's business and are not read. A link to a place on its own page
  where no element has that id, and no `<a>` that name, is a `broken-reference` in the words of
  every other id that points nowhere (`#top` is the browser's own and is quiet); a fragment
  shaped like a route (one with `/`, `!`, `?` or `=`) is no id and says nothing. Three
  decisions, each pinned by a test: a link with a click listener of its own is a button written
  as a link and is quiet; a link under a container, a document or a window that listens for
  clicks is not judged and is counted in `manual[]`, never a finding and never exit 6; on a
  page whose window listens for `hashchange` or `popstate`, `#` and a fragment are addresses
  for its router, counted in `manual[]`. A link that says it is a button (`role="button"`) or
  is `aria-disabled`, a link that is not rendered, and anything under `data-operable-ignore`,
  is not judged. The browser driver's own click listener on the window is told from the page's
  by where it was registered from, so the command does not read every page as one that answers
  clicks. `operability-audit.mjs` passes the lock's folder to the audit; no flag changes. When links
  were read and not judged its verdict line says how many and why (`links not judged: N of M`),
  and the report's `summary.linksNotJudged` carries the count.
  **Proof:** `fixtures/operable/links.test.mjs` (48 cases, one of them every `.good` page of
  the operable and layout folders) and four more through the command; 93 of 93 planted breaks
  caught. Seven fixtures of other rules had links to places that were never on their pages;
  each now names a place that is there.
  **On real work (read-only):** 599 pages in 33 trees, none of which declares `operable`, so no
  verdict changes today. Run by hand over all of them, the rule read 104 rendered links on 20
  pages: 62 placeholders and 4 places that are not on their page, on 8 pages; 13 links on 3
  pages sit under a listener and are counted, not judged; no page is inconclusive and no file
  was missing. Every finding is what it says: those pages are pictures of navigation, which is
  what leaving `operable` off is for.
  **It cannot see:** what a script does with a click, where a link over http(s) or a path a
  server resolves leads, and whether a listener on a container answers the link under it. A
  page listener registered from code that names no source (a string timer, `new Function`) is
  read as the driver's, so the links under it are judged.
- **Layout audit: a picture that did not load** (`scripts/layout-audit-core.mjs`, rule
  `picture-missing`, ERROR, in the layout gate; class: additive). A static screen that shows a
  broken picture used to pass every gate that has no reference to hold it against. An `<img>`
  is read from its own state (complete, with no natural size), at the source a `<picture>` or
  `srcset` chose; an SVG `<image>` and every layer of a `background-image`, the page's own
  included, keep no such state, so their address is asked for once more, and only where that
  stays on the machine or with the origin that served the page. A wrong path and an empty file
  read the same. One finding per address, with the number of places and the address as the
  way there from the page (a climb of `../` for a picture above the page's folder), judged as
  the browser resolved it, so another origin written `//host/…` or in capitals is still another
  origin. Not findings: a picture under `display:none` or `visibility:hidden` (one at
  `opacity: 0` is judged: a picture that waits there to fade in stays there when it fails),
  anything under `data-layout-ignore`, an `<img>` with no address at all (a script may give it
  one later), and a lazy picture outside the frame that the browser never asked for (counted
  in `manual[]`; one in the frame is waited for, and one that was asked for and failed is
  found). Another origin is never asked twice: an `<img>` from there that arrived is judged,
  one that did not arrive is deferred (exit 6: the network may have been away, which is
  neither a finding nor a pass), and a background or an SVG image from there is counted in
  `manual[]`. A picture still loading after 2 s is deferred. Whether the alt text is empty
  plays no part. `layout-audit.mjs` now says "could not be judged" for what it deferred, since
  that is no longer only an element that was animating.
  **Proof:** `fixtures/layout/pictures.test.mjs` (32 cases: a page served by its own origin
  through a made-up host, every `.good` page of the layout and operable folders, and two
  through `render.mjs` and `layout-audit.mjs` on a throwaway lock; no request leaves the
  machine, and the tree gains no picture file); 55 of 55 planted breaks caught.
  **On real work (read-only):** 599 pages in 33 trees: 1,750 pictures judged on 519 pages, no
  finding, nothing deferred, so no verdict changes. That run refuses every request to another
  origin; none of those pages asks for a picture there.
  **It cannot see:** whether it is the right picture, sharp enough or well cropped; a mask, a
  border image, a list marker, a background that holds an `image-set()`, a `blob:` background,
  a pseudo-element's background, the background of the `<html>` element, a `<video>` poster
  and what a canvas draws are not read. The idea of asking the page whether its pictures
  loaded is the one the motion gate already uses on a film's frames.
- **A scaffolded skill's files are held to the tree, and set-up says what it did not check.**
  Four things, each with a test that failed first.
  *The entry file.* A skill is scaffolded into a temp folder and its real `SKILL.md` is read:
  every reference (the engine's and the skill's own) is named by the entry file or by a
  reference reachable from it, every path the entry names exists, the frontmatter `name` is the
  folder, the `description` keeps the clause that it is never triggered automatically, and the
  file stays under a byte ceiling. A reference counts as named by its file name alone or with
  the folder it is in: not inside a web address, a wrong folder or an HTML comment. Paths are
  compared letter for letter, so a name in another case fails on a file system that would not
  mind. An excuse fails when what it excuses becomes reachable, appears or is no longer named.
  First red: `references/delegation.md` was named by nothing; the template's index has a line
  for it now. The existing path test also reads the references and the scaffold: twelve paths
  did not resolve. Five were wrong text and are fixed (`references/behavior-kit.md`,
  `references/mode-b.md`, `references/spec-capture.md`, the social archetypes); five are what a
  motion piece links through its `kit` folder, read now as the engine's `runtime/motion/` that
  folder is a link to; two are excused by name with a reason.
  *`new-system.mjs --out <dir>`* writes the skill to `<dir>/<name>/`. Its `SKILL.md` names the
  lock from the skill's own folder, and the note in its capture folder names the engine as
  `ENGINE`, the name `SKILL.md` gives it, so a skill scaffolded into a project holds no path of
  the machine it was made on: a test reads every file of the tree for one. Without `--out`: the
  home skills folder and the same bytes as before, the engine's own path in that note included,
  pinned by a test that gives the script a throwaway home. The script now refuses, exit
  2 and nothing written, what it used to accept or crash on: a name ending in a hyphen or with
  two in a row (a stack trace before, when no title was given), a name over 64 characters or a
  description over 1,024 (both tested either side of the limit), a title with a line break or
  another control character (it wrote frontmatter keys of its own; every character of the class
  is tried), a flag it does not know (`--ouput` wrote to the home folder), a flag with no value
  or an empty one. A folder that cannot be written is a message and exit 2, not a stack trace
  and exit 1; what the failed run made is removed, and nothing that was there before it.
  *`setup-check.mjs`* reports the tools other scripts send the reader to it for: `esbuild`,
  `react`, `react-dom`, `ffmpeg`, `ffprobe`. They are optional: an absent one gets an `[absent]`
  line with what stops and how to add it, the verdict stays `READY` and names what is not
  available, exit 0. A core package missing is `NOT READY`, exit 2, as before. `FFMPEG` is read
  as `motion.mjs` reads it (the path of a file) and `FFPROBE` as `activity.mjs` does (a path,
  or a command name on PATH); with a command name in `FFMPEG` that is on PATH the line says
  the export stops and `activity.mjs` runs. Before this, a machine without the bundler was sent
  to setup-check by `ui-sdk.mjs update` and told all checks passed. A test reads every string
  in `scripts/` that names setup-check and requires setup-check to report on what the message
  is about.
  *The workflow* names each action by its full commit with the version in a comment (both were
  `@v4`, a tag that can be moved). A test reads one shape, `uses: owner/repo@<commit> # v1.2.3`
  on one line, and fails by name on any other line that carries the key (in braces, in quotes,
  the action on the line below, commented out, or the word and its colon in a comment).
  Planted breaks: 114 of 114 caught, in eleven lists enrolled in CI.
  **On real work (read-only):** 14 skill entry files above 72 locks. None has a name or a
  description over the limit; 1 lacks the never-automatic clause; 7 sit in a folder that is not
  their name (working copies); 7 are over the ceiling, which holds the template's output and
  not a skill that has grown. Every one leaves several references unnamed: a skill scaffolded
  earlier never learns of an index line added since. That is not fixed here.
- **Three tests no longer assume this tree's own fixtures** (found by carrying the engine into a
  tree that vendors it). The no-browser harness drives any script that loads the browser package
  and takes `--lock` with the golden lock alone, listed or not, so a script a tree adds beside
  the engine's is held from its first commit; the UI SDK wrap test reads the call-to-action
  button from the golden page instead of quoting its words, and its React fixture declares a
  face for every font file the golden lock names; the token-scales schema test
  validates the `tokens` part of the schema, so a tree whose schema differs elsewhere holds the
  four families the same way. No behaviour of any script changes. Planted breaks re-run: 3 of 3
  and 8 of 8.
- **`capture-figma.mjs` derives and emits the four optional scales.** Variables named
  `opacity|alpha/…`, `blur/…`, `z-index|zindex|z/<role>` and `breakpoint/<name>` become
  `tokens.opacity`, `tokens.blur`, `tokens.zIndex` and `tokens.breakpoints`. An opacity may be a
  fraction, a percentage, or a number over 1 and up to 100, which is how Figma stores an opacity
  variable: that one is read as a percentage and a warning says so. A variable scoped `OPACITY`
  with no family in its name joins the scale by its scope. Blur and breakpoints take px only
  (`0.5rem` and `48em` are skipped with a warning, not read as numbers). The three derived files
  carry them only when the lock does: `--opacity-<percent>`, `--blur-<px>`, `--z-<role>` and
  `--breakpoint-<name>` in `tokens.css`; `opacity`, `blur`, `zIndex` and `screens` in
  `tailwind.tokens.cjs` (`screens` holds the px itself, because a media query cannot read a custom
  property); four typed groups in `tokens.dtcg.json`. On `--derive`, an entry of a hand-edited
  lock that could not be one safe declaration (a role name with a space or a brace, an opacity
  over 1, a negative blur) is left out and named in a warning.
  **No change for a lock without the scales:** the motion fixture, which ships its derived
  files, re-derives byte for byte, so recorded provenance hashes stay valid.
  **Proof:** the token-scales test under `fixtures/capture/` (15 cases); 32 of 32 planted breaks
  caught. One older test used `OPACITY` as its example of a scope with no lock family; it now
  uses `WIDTH_HEIGHT`.
- **Four more scales a lock can declare** (schema: additive, all optional; lint section
  `token-scales`, WARN, the class of `tokens-only-spacing`). `tokens.opacity` (a list, 0 to 1),
  `tokens.blur` (a list in px), `tokens.zIndex` (layer role → integer) and `tokens.breakpoints`
  (name → px). Where a lock declares one, a literal value off it is drift, reported once per
  value and file with its line, the nearest value on the scale (by role name for layers and
  breakpoints) and the whole scale. Always allowed: opacity 0 and 1, blur 0, z-index `auto`,
  0, 1 and -1 (order inside one component is not a layer), and the pixel just under a breakpoint
  (`max-width: 767px` and `767.98px` are the breakpoint at 768). Breakpoints are read from
  `@media` and `@container`, in the colon and the range syntax; a height, a resolution and a
  width in a declaration are not breakpoints. A family the lock does not declare is not judged
  and one SKIP row names every such family.
  **The rule for the schema:** a token family enters it only with a gate that reads it. Sizing
  roles, states, gradients and chart palettes were on the same list and are NOT added: nothing
  reads them. The target-size check takes its floor from the surface, not the lock; the
  rendered `colour-unbound` rule already holds a gradient's colours to tokens.
  **Proof:** `fixtures/lint/token-scales.test.mjs` (20 cases, one of them the schema: it takes
  the families, every one is optional, seven values of the wrong kind are refused); 35 of 35
  planted breaks caught in the lint and 8 of 8 in the schema; a 34th negative fixture, and the
  other 33 fixture locks now declare the four scales so that none of them skips.
  **On real work (read-only):** 53 locks, none declares a family yet, so each gets one SKIP row
  and no verdict changes. With impossible scales forced on the same trees, the section reads
  1,644 opacity values (82 distinct), 568 z-index values (15), 108 blur radii (24) and 78
  breakpoints (15) in 180 files, every one a real value of its kind: that is the drift these
  scales would hold once a system declares them.
  **It cannot see:** a value from `var()` or `calc()`, a unit other than px for blur and
  breakpoints, a utility class, and a style object in script. The families and the phrase "the gate decides
  the field" come from the review of ux-ui-agent-skills (NOTICE).
- **The mirrored render** (`rtl-overflow`, ERROR, in the layout gate). A screen whose `locales`
  (its own, else the lock's `content.locales`) include a right-to-left one (`ar`, `he`, `fa`,
  `ur` and others by language, any tag with an `Arab` or `Hebr` script subtag) is laid out a
  second time with `dir="rtl"`, after the capture and the layout audit, and put back. What
  leaves the frame or is cut by a box ONLY when mirrored is one finding per page, naming up to
  five elements with the pixels each loses. The usual cause is a physical margin, padding or
  offset where a logical one was meant. Boxes are read, not scroll widths, so a page that hides
  its own sideways overflow hides nothing from it. Not findings: what is lost in both
  directions (a drawer parked off the frame), what a sideways scroller holds, what is not
  shown, what is opted out, and what is moving by itself (said in `manual[]`). A transition the
  flip starts is taken to its end before measuring. A page already right to left is not
  flipped. No schema change: `locales` was already there, and said "must render without
  overflow".
  **Proof:** `fixtures/layout/mirror.test.mjs` (12 cases, three of them through `render.mjs`
  and `layout-audit.mjs` on a throwaway lock); 24 of 24 planted breaks caught in the measure and
  6 of 6 in the renderer.
  **On real work (read-only, forced):** 660 pages, none of whose locks lists a right-to-left
  locale, so no verdict changes today. Forced, 63 pages lose something when mirrored, 43 ms a
  page on average.
  **It cannot see:** a translation that runs longer (the copy stays in its own language), a
  layout that fits but did not mirror (a physical margin on the wrong side, an icon that should
  point the other way), and a layout a script computed at load. The paired render and "fail
  only on what the flip adds" follow ux-ui-agent-skills (NOTICE), which reads the page's scroll
  width and so is blind to a page that hides its overflow.
- **The guidance is held to the lint** (`fixtures/docs/doctrine.test.mjs`). A reference is what
  a model reads before it writes a screen and the lint is what judges the screen after; when the
  first shows as the way to do it what the second fails, every screen pays for it. Every piece
  of code the teaching documents show (the references, the skill template and scaffold, the
  guide, the FAQ, the README: 53 files, enrolled by walking the tree) goes through the real
  `adherence-lint.mjs`: fenced css, html and script blocks, inline spans that are CSS
  declarations, inline spans that are a tag. No pattern is copied into the test, so a new lint
  section joins by being named. An ERROR from a section that forbids a construct in any design
  system (raw colour, `transition: all`, raw motion, banned fonts, placeholder copy, radius
  arithmetic, scheme mixing, accessibility, export artifacts) is allowed only where the line,
  the three lines above a fence or the heading says it is what not to do. Two examples the
  guidance shows as wrong on purpose are named as canaries: if the lint stops firing on either,
  the examples no longer reach it.
  **Found:** nothing. No document teaches what the lint fails today.
  **Proof:** 9 of 9 planted breaks caught (a reference made to teach each of eight failing
  constructs, and a canary removed).
  **It cannot see:** advice given in words, a bare value outside a declaration (`ease-in`, a
  hex on its own), a WARN (work the lint lets through), and a contradiction with a rule that
  depends on the lock (an off-scale spacing value, an unknown token name). Findings about a
  whole file (no focus rule in it, a skipped heading level) are left out by the lint's own
  wording, since an example is a fragment. The idea follows ux-ui-agent-skills (NOTICE).

- **Planted breaks, kept and run** (`scripts/mutation-run.mjs`, `fixtures/mutation/`, CONTRACT
  §Invocation contract). A test that has never failed has not been tested, and the lists of
  deliberate breaks that proved earlier suites were written in a scratch folder and thrown away.
  A list now lives beside the tests it proves (`fixtures/<area>/<suite>.mutations.mjs`: a target
  file, what to copy, the suite to run, one string replacement per break). The runner plants each
  break in a copy and requires the suite to fail: exit 0 every break caught, 1 a break survived,
  2 could not look. A break whose text has drifted out of the file is NOT APPLIED and fails the
  run, so a list cannot quietly prove less than it says; a break that leaves the file
  unparseable and a suite already red are refused the same way. First lists: 37 breaks for the
  raw-colour scanners, 21 for the two layout rules below; both run in CI. One trap found building
  it: a nested `node --test` inherits `NODE_TEST_CONTEXT` from a parent runner and exits 0
  whatever happened, so every break "survived" until the variable was dropped. The practice of
  setup assertions on automated mutations follows ux-ui-agent-skills (Thientan Soparat, MIT;
  NOTICE).
- **Operability audit: dialogs opened and driven** (`scripts/operability-core.mjs`, rule
  `dialog-focus`, ERROR; class: verdict-changing for a screen that declares `"operable": true`
  and a dialog trigger). The audit's manual list said where focus goes when something opens was
  not judged, because a page cannot say how to open itself. A trigger can: `aria-haspopup="dialog"`,
  or `aria-controls` / `popovertarget` / `commandfor` naming a dialog. Each such trigger is
  focused and clicked, and the keyboard a person would use is driven. One finding per fault:
  nothing opens; focus stays outside what opened; Tab or Shift+Tab leaves a dialog that says it
  is modal; Escape does not close it; focus does not come back to the trigger. A native modal's
  trap is the browser's, and a dialog that does not say `aria-modal="true"` may let focus
  leave. After a fault the pass puts focus in or closes by a Close button, so each dialog is
  judged on every point; one that will not close ends the pass and is deferred. It follows
  `--no-patterns`, with the keys and the clicks. No lock field was needed.
  **Proof:** `fixtures/operable/dialogs.test.mjs` (4 cases; six dialogs each broken one way, a
  correct custom modal, the native one, a non-modal panel) and `dialogs.mutations.mjs`, 21 of 21
  planted breaks caught. The first fixture let three breaks through because each dialog sat
  next to its trigger in the page, so Tab walked into it by accident; they now sit at the end,
  as a portal would put them. NOT YET SEEN ON REAL WORK: none of 110 real pages sampled declares
  a dialog trigger. The check follows ux-ui-agent-skills' focus-trap gate (NOTICE), which needed
  a selector typed per page and did not test Shift+Tab or where focus was on opening.
- **verify --check: does the last verdict still stand?** (`scripts/verify.mjs`,
  `.report/<screen>.verify.json`, CONTRACT §Invocation contract; class: additive). A report says
  what was true when it was written, and nothing said whether the screen had been edited since.
  Every verify run now stores, per screen, its verdict with the hashes of what the verdict was
  reached on, taken before the gates ran: the lock, the screen's reference image, the gate
  scripts, and every file under the lock's directory the screen can load (its page,
  stylesheets, scripts, images, fonts, derived tokens; not other screens' pages or references,
  dot directories, `node_modules`, a symlinked directory). `verify.mjs --lock L --check` runs
  no gate and writes nothing; it hashes the same things now and prints one line per screen:
  `FRESH`, `STALE` (naming the lock, the reference, the gate scripts, or the files changed,
  added and removed), `FAILING`, `INCONCLUSIVE`, `UNMEASURED`. Exit 0 every screen FRESH, 1 a
  standing fail, 6 anything else. One file per screen, so verifying one screen leaves the
  others' verdicts standing. It catches the honest mistake, a screen edited after it passed;
  it is not a signature.
  **Proof:** `fixtures/verify/verify-check.test.mjs` (12 cases on a two-screen project with
  stub gates) and `verify-check.mutations.mjs`, 19 of 19 planted breaks caught; on the golden
  screen, FRESH after a run and UNMEASURED once the report folder is gone. The idea of binding a
  result to the bytes it was measured on is ux-ui-agent-skills' receipt (NOTICE); two holes its
  readers found there are closed here: only the page was hashed, so a changed stylesheet left a
  pass standing, and a pass from any one gate cleared the page, where here the stored verdict
  is verify's own for the screen.
- **Operability audit: target size** (`scripts/operability-core.mjs`, rule `target-size`, WARN;
  class: additive). WCAG 2.5.8 as written, not as a width check: a native control or control
  role, measured together with its label, under 24x24 px is a finding only when another target
  lies inside the 24 px circle centred on it: a full-size neighbour's box, or a small
  neighbour's own circle (the criterion's spacing exception, which a centre-to-centre test gets
  wrong for a small target hard against a large one). A page whose `<html>` carries
  `data-phone-runnable` is held to 44, as `references/surface-classes.md` rules: the floor
  follows the input, never the width. Not judged: a link that is part of a line of text, a form
  control the browser draws, a disabled control, an input of two pixels or less, an element
  that merely answers a click (a backdrop, a label), anything under `data-operable-ignore`. One
  finding per size with the count, since a toolbar repeats one size. `targets: false` leaves
  the pass out of `auditPage`.
  **Proof:** `fixtures/operable/targets.test.mjs` (4 cases, four pages) and
  `targets.mutations.mjs`, 20 of 20 planted breaks caught. The first full run failed two of the
  engine's own older "good" pages: a click-only backdrop and a label were being measured as
  targets, and one page really did stack 20 px rows (fixed in the fixture). MEASURED read-only
  on 110 real pages: 274 targets, and the one finding of the first run was false, a one-pixel
  hidden input carrying a custom dropdown's value; none after. The check follows
  ux-ui-agent-skills' target-size gate (NOTICE).
- **Operability audit: what a reader who asked for less motion gets** (`scripts/operability-core.mjs`,
  rules `reduced-motion-loss` ERROR and `motion-not-reduced` WARN; class: verdict-changing for a
  screen that declares `"operable": true` and loses content under the preference). The lint
  warns when a source has motion and no `prefers-reduced-motion` block; whether the block does
  the right thing was never looked at, and the audit opened every page with `reduce`, so it only
  ever saw one side. The pass reads the live page twice, flipping the media query with no
  reload, and hands the page back as it was opened. `reduced-motion-loss`: an element visible
  with no preference and gone under `reduce`, which is what happens when an entrance animation
  was the only thing taking it from opacity 0 and the reduced-motion rule switches animations
  off without setting the end state; reported once, at the outermost element that vanished.
  `motion-not-reduced`: under `reduce`, a running CSS animation whose keyframes move geometry
  or a declared transition on a geometry property, 100 ms or longer; one finding per motion.
  Not motion here: a fade, a colour transition, `all` (it cannot be told apart from a colour
  change), and whatever sits inside `aria-busy`, a status, a progress bar or an alert. Said in
  `manual[]`: motion driven by script and a script that reads the preference once at load are
  not judged. `motion: false` leaves the pass out of `auditPage`.
  **Proof:** `fixtures/operable/motion.test.mjs` (7 cases, four pages, opened both ways) and
  `motion.mutations.mjs`, 20 of 20 planted breaks caught. One fault found on the way: a
  keyframe's own `offset` key (its position in time) read as the `offset-path` family, so a
  fade counted as movement. MEASURED read-only on 110 real pages: 6,660 elements read, median
  0.2 s a page, no content lost anywhere, and 85 elements on five pages sharing two utility
  transitions that list `transform`, which is why findings are grouped. The double read follows
  ux-ui-agent-skills' reduced-motion gate (NOTICE); its property test matched `line-height` and
  `border-top-color` as motion, and its `transition: all` rule failed pages that only change colour.
- **Operability audit: text contrast, measured on what is painted** (`scripts/operability-core.mjs`,
  rule `text-contrast`, WARN; class: additive). The lint judges contrast on the lock's token
  pairs; nothing judged the screen. A colour-against-colour reading cannot: it scores white text
  on a gradient against nothing, and misses a translucent colour and a faded group. This pass
  photographs the page once with every glyph made transparent (the plate), reads each text's
  fill colour through a one-pixel canvas (a computed colour comes back in the syntax it was
  written in, so `oklch(0.82 0.02 250)` cannot be read as three numbers), multiplies its alpha
  by every opacity above it, lays it over the plate's pixels under each line, and keeps the
  palest tenth: 4.5:1, or 3:1 at 24 px or 18.66 px bold. Each enabled control's text is judged
  again on hover and on focus; a state is reported only where the text passes at rest. Exempt:
  a disabled control, text cut away by hidden overflow (screen-reader-only text), anything
  under `data-operable-ignore`. Said in `manual[]`, not judged: the focus indicator, icons,
  borders, placeholders, SVG text, gradient-filled text, text outside the rendered frame.
  `contrast: false` leaves the pass out of `auditPage`.
  **Proof:** `fixtures/operable/contrast.test.mjs` (5 cases, two pages: pale grey at 2.07:1,
  white across a gradient, 30 % black, a faded group, pale `oklch()`, pale on hover, pale on
  focus) and `contrast.mutations.mjs`, 24 of 24 planted breaks caught. MEASURED read-only on
  110 real pages: 949 texts and 272 states judged, median 0.28 s a page, 125 findings on 16
  pages, all at rest (white on bright cyan at 1.89:1, status labels on their own tint near
  2.9:1). The first run also reported a button's text at 1.05:1 on hover, and that was the
  audit's fault: the page forces its transitions with `!important` inside a cascade layer,
  which beats any rule added later, so the colour was read part-way back from the transparent
  plate. Transitions are now ended through the animation API (`CSSTransition.finish()`), in
  this pass and after a click, instead of trusting a stylesheet to stop them. The plate
  follows ux-ui-agent-skills' render-contrast and state gates (NOTICE), with the background
  read from pixels instead of `background-color`, which is what its readers found it missing.
- **Operability audit: a toggle that does nothing, and a state nobody can see**
  (`scripts/operability-core.mjs`, rules `dead-state` and `invisible-state`, both ERROR; class:
  verdict-changing for a screen that declares `"operable": true` and holds a toggle that is a
  picture). After the key pass, every control that declares a two-state attribute is pressed
  once: `aria-pressed` or `aria-expanded` on a button, `aria-checked` on a custom switch or
  checkbox, an unselected tab. `dead-state`: the attribute is the same after the click.
  `invisible-state`: the attribute changed and fewer than 24 px of the page did, read from two
  photographs (the number the focus rule already uses). The press is a DOM click, so no pointer
  travels: nothing is hovered and focus stays put, and the photographs differ only by what the
  click did. Not pressed: `mixed`, a native checkbox or radio, a real link, a submit button, a
  disabled control, anything under `data-operable-ignore`. A control something else lies over
  at its centre is deferred, never counted. A page that repaints by itself (two photographs
  with nothing pressed differ) cannot be judged on visibility and says so; a dead control there
  is still dead. A toggle is pressed twice, to put it back; at most 40. `--no-patterns` leaves
  this pass out with the keys.
  **Proof:** `fixtures/operable/clicks.test.mjs` (9 cases, six pages) and
  `clicks.mutations.mjs`, 20 of 20 planted breaks caught. Read-only on 32 real pages that
  declare such states: 156 toggles pressed, no error, 156 dead, all in one static capture of a
  third-party application, which is what a capture is. The check follows ux-ui-agent-skills'
  interactive gate (NOTICE) with its two holes closed: there, any mutation anywhere on the page
  counted as an effect, and a control that could not be clicked was counted as clicked.
- **Layout audit: a painted colour that follows no token** (`scripts/layout-audit-core.mjs`, rule
  `colour-unbound`, WARN; class: additive). The rendered twin of the lint's raw-colour rule. The
  lint reads source, so it sees a hex in a stylesheet and misses a colour set by script, written
  in a notation it does not parse, or arriving from a stylesheet outside the scanned tree. This
  rule asks the page itself: every custom property on the root or on a `[data-theme]` scope that
  is a colour, or holds one (a shadow, a gradient, a whole border, a bare channel triple), is
  forced to one sentinel on every element; a painted colour that did not move is connected to
  no token. One finding per colour, with the number of elements and the first of them. Absolute
  white and black go to `manual[]`, as the lint carves them out. A page that declares no colour
  token is not judged and says so. The page is put back as it was found. It cannot see a colour
  wired to the wrong token: that needs ground truth.
  **Proof:** `colour-unbound.bad.html` (a keyword, `oklch()`, a colour set by script, an SVG
  attribute, a border, a shadow: six findings) and `.good.html` in `fixtures/layout/`; 17 planted
  breaks in the layout list (38 of 38 caught). One was found by the test before any break: the
  transparency test read `rgb(204, 0, 0)` as transparent because it ends in ", 0)". MEASURED
  read-only on 660 real pages: 955 findings on 344 pages, by kind border 505, background 101,
  text-shadow 95, gradient 92, text 73, shadow 45, fill 38, stroke 6; the commonest is a
  hand-written `rgba(0, 0, 0, 0.1)` hairline (273). Those sampled were real. The idea of asking
  what is connected, rather than what looks right, is claude2figma's (NOTICE).
- **Layout audit: cut-off words and overlapping controls** (`scripts/layout-audit-core.mjs`,
  rules `text-clipped` and `control-overlap`, both WARN; class: additive, no verdict changes
  without `--strict`). `text-clipped`: a box that hides part of its own words (overflow hidden or
  clip) and shows no ellipsis or line clamp, measured on the rects of the element's own text
  nodes against its clip edge: more than 2 px sideways, or more than half a line downwards. Not
  findings: a scroller, an ellipsis, a clamp, a carousel clipping its cards, and an inline box
  (overflow does not apply to one; MEASURED: the only findings on 660 real pages were six inline
  labels, all false, before that case was excluded). A box whose words are moving is deferred.
  `control-overlap`: two enabled, visible controls in one layer whose per-line rects, clipped by
  every ancestor that hides overflow, share more than 25 % of the smaller one's area. Not judged:
  a control inside another, a positioned control lying wholly inside another (a clear button in
  a field), a wrapped link's bounding rectangle, a collapsed panel, and controls in different
  layers (a dialog, a menu, a fixed bar over the page). Zero findings on the same 660 pages.
  **Proof:** one bad and one good page per rule plus a moving ticker in `fixtures/layout/`;
  `fixtures/layout/layout-rules.mutations.mjs`, 21 of 21 planted breaks caught. Both checks
  follow ux-ui-agent-skills' overflow gate (NOTICE), rebuilt on the engine's audit with the
  layer and clipping rules its version lacks.
- **Plugin-sandbox capture scripts** (`runtime/figma/inventory.js`, `components.js`,
  `binding-census.js`, `runtime/figma/README.md`; CONTRACT.md §Plugin-sandbox scripts). The
  model pastes a file into the Figma MCP's `use_figma` and gets back a `capture.json` fragment.
  `inventory.js` reads the file's collections, variables and text, paint and effect styles through
  the Plugin API, follows aliases across collections, writes colours once per mode and numbers
  once, and writes every text style as a `Font(...)` composite with its `lineHeight` and
  `letterSpacing` units inline, so the bare value that forces `letterSpacingUnit` (1.1.1) never
  arises; every variable's declared `scopes` go to `variableScopes`; what the sandbox cannot
  express (a gradient paint style, an `AUTO` line height, a boolean) is a note, never a guess;
  the subscribed library collections are named and declared unread. `components.js` seeds the
  anatomy index with one page's sets and solos. `binding-census.js` counts, per property class,
  how much of a component sheet's masters is bound to styles and variables and what the raw
  colours, paddings, gaps and radii are: the "spacing and radius are often not variables" field
  note, measured. All three are read-only by contract: `fixtures/capture/plugin-scripts.test.mjs`
  scans them for the Plugin API's writing members, proves the scan fires on planted writes, runs
  each script under a mock of the API shaped from `@figma/plugin-typings` 1.143.0 and feeds the
  inventory into the real `capture-figma.mjs`. No live Figma file is in the suite; the README says
  so and names the typings version the mock follows. The census adapts the post-write audit of
  claude2figma (Sen Lin, MIT; NOTICE).
- **Scope routing in capture-figma** (`scripts/capture-figma.mjs`, `fixtures/capture/variable-scopes.test.mjs`).
  An optional `variableScopes` in `capture.json` routes a number no name family claims by its
  declared scope (`CORNER_RADIUS` → `tokens.radii`, `GAP` → `tokens.spacing`) and warns, never
  fails, when a name's family and its scopes disagree; the name keeps the routing. Any other
  shape is exit 2. Locks without it derive byte-identically (patch).
- **Capture preflight and binding census** (`references/spec-capture.md`). Four checks and a
  status block before the first value is read (session, file, libraries, inventory), with a
  consumer file's zero subscribed libraries named as the first finding; the Plugin-API inventory
  route beside `get_variable_defs`; the census as the number that replaces "often" in the field
  notes. The preflight adapts claude2figma's (NOTICE).
- **A 3:4 cover format and ten cover archetypes** (`skill-scaffold/capture/formats.json`
  `social-3x4` with a 10% safe zone on every edge; `skill-scaffold/capture/templates/social/ARCHETYPES.md`).
  Compositions for a person and a title on a portrait canvas: the law of layers (background, title,
  person, props; the title behind the person, never over the eyes or mouth), the safe margin, ten
  archetypes with their fixed and variable parts and when to pick each, the three-round intake
  (recommend, then list), and what is written per cover. The person is a captured cut-out, never
  a likeness. Re-expressed from oh-my-cover-design and gbro-cover-design (MIT; NOTICE), where
  they are prompts for an image model.
- **Method and disclosure from ux-ui-agent-skills** (Thientan Soparat, MIT; NOTICE), read in
  full from a tarball with nothing run, seven readers against a ledger of 597 rows (65 NEW,
  82 EXTENDS, 193 LESSON) and a second session's six; nothing from its design-system library,
  token values, pages or code is carried. In the references: cold-start evaluation runs with a
  provenance column (blind against in-session), blind outputs never edited, and an answer key
  of seeded defects that pass every gate for scoring the critic (`references/eval-harness.md`,
  the scaffold's `evals/HARNESS.md`); the delegated critic's stance, two-sided brake and
  concrete render protocol, and the rule that a captured signature outranks a generic slop
  tell (`references/taste-and-composition.md`); Thai leading and line breaking with the
  evidence that live Thai systems ship leading a readability check would fail, so on a lock
  screen it is a layout finding, never a fidelity failure (`references/microcopy-a11y-i18n.md`);
  domain checks for charts no gate sees (`references/dataviz-craft.md`); the implicit grid
  column and the visually-hidden span that widen a page (`references/modern-css.md`); when a
  width sweep and a mobile-first strip test apply (phone-runnable pages only, never a fixed
  frame) and the foldable widths as a dated third-party claim (`references/surface-classes.md`).
  `SECURITY.md` now states what the engine writes and where, the only commands that reach the
  network, and what stays on disk and can quote a system's material, each claim naming its
  file. `CONTRIBUTING.md` rule 2 gains the header docstring and the gate-gap report;
  `.github/ISSUE_TEMPLATE/gate-gap.yml` is that report's shape. Gates proposed from the same
  read and not built here (a merged list goes to the owner first): rendered contrast per state
  with composited backgrounds, target size with the criterion's three exceptions, a focus trap,
  reduced-motion parity, an interactive-contract click, clipped text and overlap, a report
  bound to the source's hash, and lock token families for sizing, states, opacity and chart
  palettes.
- **Behaviour kit: a vendored runtime and its checker** (`runtime/ui-sdk/`, `scripts/ui-sdk.mjs`,
  `references/behavior-kit.md`; UI SDK by Vercel, Apache-2.0, pinned at 0.1.0-beta.10, credited
  in NOTICE). The engine proved how a screen looks and nothing about what it does. The runtime's
  headless elements wrap a design system's own markup and write the role, the ARIA, the tab
  stops and the state onto it, while every class, token and pixel stays the lock's: the tests
  wrap the golden screen's button and the two screenshots are the same bytes. `ui-sdk.mjs link`
  puts the runtime inside a capture so it loads from the lock's own tree and renders under an
  offline lock; `verify` holds the copy to recorded hashes; `outdated` and `update` move it to a
  newer release. Its default stylesheet is left out on purpose. `operability-audit.mjs` gains a
  pattern pass, on by default: every tab list, radio group, toolbar, tree, listbox, combobox,
  slider, switch, checkbox, menubar, open menu and open dialog with an authored role is handed
  to the runtime's own checker, which presses the pattern's keys and reports where focus and
  state did not follow, as `pattern-<name>` ERRORs. The checker reads only roles, ARIA, tabindex
  and focus, so hand-written markup is judged the same way: hand-made tabs that rove, wrap and
  answer Home and End pass, and a role that only looks like a widget fails. `--no-patterns`
  leaves the pass out for a screen that is meant to be a picture. A component library written
  in React takes the same behaviour from `@ui-sdk/react`, an exact-version dependency that
  `build-component-fixture.mjs` bundles into the fixture page; `ui-sdk.mjs verify` fails when
  that pin and the vendored version differ. Known gap in this version, written in the reference
  and pinned by a test that will fail when upstream closes it: a radio group inside `ui-field`
  is not named by the field's label. The audit's `unnamed-group` rule catches it.
- **Operability as a ship gate, per screen** (`design-lock.schema.json` `screens[].operable`,
  `verify.mjs`). A screen that declares `"operable": true` takes `operability-audit.mjs` as a
  gate after layout and before the pixel diff, and its row shows `operable=`. A finding fails
  the screen, an audit that had nothing to operate makes it INCONCLUSIVE, and the diff still
  runs. A screen that does not declare it is not audited and its row is unchanged.
- **Rendered operability audit** (`scripts/operability-core.mjs`, `scripts/operability-audit.mjs`).
  The `a11y` lint section reads the source; this renders the screen in the pinned Chromium and
  reads what the browser built, with no ground truth and nothing from the lock but where the
  screen is and how big, so it holds for any design system. ERRORs: a control whose computed
  accessible name is empty; an id reference that points nowhere (`aria-labelledby`, `label[for]`,
  `aria-controls` unless the trigger is collapsed, `aria-owns`, `aria-activedescendant`,
  `aria-errormessage`); a radio group, tab list, listbox, tree, grid or dialog role exposed
  with no name, read from the browser's accessibility tree; an explicit role missing the state
  its pattern cannot work without
  (`aria-checked`, `aria-expanded`, `aria-valuenow`); a `tab`, `option`, menu item or `treeitem`
  outside its container role; an element that answers a click and cannot be reached from the
  keyboard; a Tab stop on a control where fewer than 24 px of the page change when it has focus
  (the page is photographed focused and not focused at every stop). A dangling
  `aria-describedby` is a WARN (`--strict` fails it). `data-operable-ignore` opts a subtree out.
  Exit 6 when the page has nothing to operate or the Tab walk was cut at `--max-stops`; exit 5
  when the page does not load or never becomes ready. The report keeps `manual[]`, what it does not judge: the keys inside a
  composite, focus on open and close, screen reader output, contrast, any state but the rendered
  one, a text caret as a focus indicator, shadow roots and iframes. Fixtures: `fixtures/operable/`
  (one bad/good page per rule, the golden screen clean; the tests were checked by breaking the
  audit one line at a time: 48 breaks, each caught by a test).
- **Layout self-consistency gate** (`scripts/layout-audit-core.mjs`, `scripts/layout-audit.mjs`;
  `render.mjs` now also writes `.render/<screen>.layout.json`; `verify.mjs` runs the gate as
  `layout` between geometry and the pixel diff). The geometry gate needs the lock's Figma rects
  and skips a B2 screen by design; this gate needs no reference. It runs inside the rendered
  page and asks whether the boxes agree with themselves: a control whose content, padding and
  borders need more height than it has, and a container whose last child sits inside its own
  bottom padding, are ERRORs; words under 8 px from their surface's edge, type under 10 px, a
  number and its unit broken over two lines, one-line rows over 3.4× their type, a `[data-pane]`
  left more than 65 % empty, one nav mixing filled and outline glyphs, an emoji standing in for an
  icon, and a control padded on one side only are WARNs (`--strict` fails them). `data-layout-ignore`
  opts a subtree out. The report keeps `manual[]`, what the audit does not judge. Fixtures:
  `fixtures/layout/` (one bad/good page per rule, the golden screen clean).
- **Exit code 6, INCONCLUSIVE** (CONTRACT §Exit codes): the tool could not judge — nothing to
  measure, or geometry still moving when measured. Not a pass, not a finding; a finding (1) and
  the setup codes (2–5) take precedence. `layout-audit.mjs` uses it; `verify.mjs` gives every
  screen a `status` of `pass`, `fail` or `inconclusive` plus `manualReview[]` notes (the taste
  gate, and what the layout audit says it cannot see), prints `INCONCLUSIVE` in the row, and
  exits 6 only when nothing failed and some screen could not be judged. `VERIFY_SCRIPTS_DIR` is
  verify's test seam (stub gates), proved in `fixtures/layout/verify-status.test.mjs`.
- **Continuity gate for films** (`scripts/continuity-core.mjs`; `motion.mjs check` gate
  `continuity`, after `layout`). Because a film is a pure function of `t`, every frame is drawn
  in turn (a stride past 360 samples, said on the line) and the box of every visible element
  recorded; a one-frame step of more than 2 px that is more than three times the movement either
  side is a jump (FAIL); an element appearing at full opacity and staying put, or vanishing from
  full opacity, in one frame is a pop (WARN). Cut windows (the kit's new `meta.scenes[].cutHalf`),
  travel from off the frame, a reveal from under a moving plate and `data-snap` are not judged;
  under four samples is SKIP, named inconclusive; a deck is SKIP. Planted fixture
  `continuity-jump` in the self-test manifest; the two clock-driven determinism fixtures
  (`determinism-timer`, `determinism-wall-clock`) tolerate the gate, since their planted value
  steps between frames by as much as each frame took to draw.

- **`phone-runnable`** (source group, ERROR and WARN; registered last in that group, after
  `export-artifacts`: the microcopy and gate-integrity sections each move one place later; 33
  sections). Opt-in per page: only an `.html` page whose `<html>` carries `data-phone-runnable`
  is judged, and an undeclared page gets no finding of any level, so no existing screen, deck or
  poster changes result. On a declared page the platform-layer faults that are wrong on any
  phone are errors: zoom switched off in the viewport meta, a `:hover` rule outside
  `@media (hover: hover)`, a `100vh` height with no `dvh`/`svh` line for the same selector (a
  `100vh` fallback above a `dvh` line passes), tappable controls with no `:active` rule or
  pointerdown listener, a `touchmove` listener that prevents default, `user-select: none` or
  `touch-action: none` on the document root, `env(safe-area-inset-*)` without
  `viewport-fit=cover`, one `theme-color` on a page that styles both colour schemes, and
  `navigator.userAgent`. A missing baseline line is a warning, with the line to add as the
  suggestion: the viewport meta's parts, `theme-color`, the tap-highlight reset,
  `text-size-adjust`, `overscroll-behavior` on the root, `touch-action: manipulation`,
  `user-select: none` on controls, and text fields under 16px. Static only: none of this shows in
  a desktop render, and a clean run does not replace a check on hardware. Negative fixture
  `fixtures/lint/phone-runnable/`; the rules are pinned in `fixtures/lint/phone-runnable.test.mjs`
  (26 cases, in CI). CONTRACT.md, model-facing rules, states the declaration.
- **`export-artifacts`** (source group, ERROR; registered last in that group, after
  `scheme-mixing`: the source sections keep their order, and the microcopy and gate-integrity
  sections each move one place later; 32 sections). Figma export leftovers in any screen source:
  the `data-node-id` attribute and the expiring asset hosts (`figma.com/api/mcp/asset/`,
  `figma-alpha-api.s3`, `s3-alpha-sig.figma.com`). Built in, fixed literals only, never a pattern read from a lock. The
  engine's own instrumentation (`data-fig-id`, `data-fig-name`, `data-fig-key`) and links to a
  Figma file are not leftovers. Negative fixture `fixtures/lint/export-artifacts/`.

### Fixed

- **`runtime/motion/devices.js` `stopsOf`**: two zoom dwells declared back to back (one ending
  where the next begins) handed the camera over in `EPS` of the clip — a 12 px snap in
  `golden-devices` at clip seconds 4 and 5 that no earlier gate could see. Stops with a different
  camera now sit at least `MIN_TRAVEL` (0.04 of the clip) apart, the meeting point giving half
  the travel to each side; the devices golden passes the continuity gate.

- **`Font(...)` letter-spacing is no longer assumed to be px** (class: major for capture bundles —
  a bundle with a non-zero bare composite letter-spacing and no declared unit now exits 2 instead
  of writing a lock; existing locks are untouched until re-captured). Figma text styles store
  letter-spacing in px or in percent of the font size, and the MCP's composite string drops the
  unit. `capture-figma.mjs` divided every bare value by the font size, so a −0.5 % headline at
  24px became −0.0208em instead of −0.005em: four times too tight, measured on a production
  banking system where every non-zero text-style letter-spacing was PERCENT. The unit now comes
  from an inline `%`/`px` suffix, else from the bundle's new `letterSpacingUnit` (`"percent"` |
  `"px"`); without either, the capture refuses and prints every affected role with both
  readings. The flat `typography/<role>/letter-spacing` path was already correct.
- **Proof:** `fixtures/capture/letter-spacing.test.mjs` (7 cases, in CI). Run against the
  previous `capture-figma.mjs`, 5 of the 7 fail; the two that pass are the px and zero cases
  the old code already handled.
- **CONTRACT.md's tree diagram had fallen behind the tree** (class: documentation correction).
  It named 10 of the 29 files in `references/` and none of `fixtures/lint/`, `fixtures/layout/`
  or `docs/`; two more test folders had been added without it in the two releases before. Nothing
  failed, because nothing read the diagram against the tree. It now names every folder and every
  reference, and the test below holds it there.
  **Proof:** `fixtures/docs/doc-claims.test.mjs` (10 cases) holds what the root documents say
  about the tree: every command names a script that exists and flags its source knows (the
  contract guard held this for CONTRACT.md alone); every engine path in backticks exists; every
  "<number> <rules, rounds, gates, scripts…>" is bound to a measure and equals it, a count
  nobody bound fails, and so does a binding no sentence uses any more; the diagram and the tree
  name the same folders and references; and four sentences of the README (its steps, its Node
  floor against `setup-check.mjs` and the public build, its exit codes against the table, its
  gate order against `verify.mjs`). The documents are enrolled by listing the root; the
  changelog is left out because history rightly names what is gone. 12 of 12 false sentences
  planted in the README and 7 of 7 in CONTRACT.md were caught. It cannot tell whether a
  sentence is true in any way that is not a name, a flag, a path, a count or an order. The
  practice of holding a README's numbers to the repository follows ux-ui-agent-skills (NOTICE).
- **The planted-break runner could not run inside a workspace** (`scripts/mutation-run.mjs`;
  class: correction, found by carrying the engine into a tree that vendors it). It linked the
  root's own `node_modules` into the copy; in an npm workspace most packages are hoisted to a
  parent folder, the suite in the copy could not import them, and every list stopped with "the
  suite fails before any break is planted" (exit 2, the honest answer, and no proof). The copy
  now gets one link per package from every `node_modules` Node itself would search from the
  root, nearest first.
  **Proof:** one more case in `fixtures/mutation/` (a package and a scoped package in a parent
  folder's `node_modules`), red before the change; 10 cases.
- **Three scripts exited 1 when the browser package was not installed** (`scripts/render.mjs`,
  `operability-audit.mjs`, `motion.mjs`; class: exit-code correction). Each imported the package
  at the top of the file, so a machine without it got Node's own uncaught module error: a stack
  trace and exit 1, which this contract reserves for a fidelity finding. The package is now
  loaded at run time and its absence is exit 2 with the script to run for the install command.
  A browser that is installed and cannot launch was already 2 or 5.
  **Proof:** `fixtures/harness/no-browser.test.mjs` (12 cases). Both states are staged with a
  module-resolve hook passed through `NODE_OPTIONS`, so the children a script spawns inherit it
  (passed as a flag it stopped at the first process, and `motion.mjs --self-test` then passed
  on a real browser its children found). Every script in `scripts/` that loads the browser
  package is enrolled by reading its source, with a floor of three so an empty match cannot
  pass; a new one must be given an invocation or a written excuse. 3 of 3 planted breaks caught.
  The stand-in for a package that imports and cannot launch follows ux-ui-agent-skills (NOTICE).
- **A lock that is not there was a finding in one script and cost a model call in another**
  (`scripts/contract-guard.mjs`, `scripts/eval-correction.mjs`; class: exit-code correction).
  `contract-guard.mjs --lock <missing>` reported an ERROR and exited 1; it is now exit 2, "could
  not look". `eval-correction.mjs` ran its real-mode model preflight before reading `--tasks`
  and `--lock`, so a mistyped path spent a call and came back with the model's message instead
  of the path; the two files are now checked first.
  **Proof:** `fixtures/harness/missing-input.test.mjs` (23 cases): every script that mentions
  `--lock` (14 driven, 2 excused with a reason) must exit 2 on a lock that is not there and
  name the path, with no stack trace and no model call (a recording stand-in for the model CLI
  sits first on `PATH`); the 8 that take `--screen` must exit 2 on an unknown id and name it.
  The other 12 already did. 2 of 2 planted breaks caught.
- **`raw-hex` let a colour through when it was written as a keyword or a modern colour function**
  (class: verdict-changing for source that paints with `navy`, `gray`, `oklch(...)` and the like;
  no lock changes). Planted in a copy of the golden screen, none of these was reported:
  `color: rebeccapurple`, `border: 1px solid gray`, `box-shadow: 0 1px 2px black`,
  `color: oklch(40% 0.1 150)`, `<rect fill="tomato">`, `style="color: navy"`. Each looks right on
  the page and is connected to no token, which is the fault the section exists for.
  - The 148 CSS colour keywords are judged by the hex they paint (table read back from Chromium
    149, 0 mismatches): an ERROR with the nearest lock token named, or the white/black WARN for
    `white` and `black`. A keyword is read only where it can only be a colour: a paint declaration
    (any property ending in `color`, the paint shorthands and their longhands, vendor prefixes
    included), a paint attribute whose whole value is the keyword, and a quoted value on a paint
    key in script or JSX. Never prose, a class name, a font or animation name, or an unquoted
    script identifier.
  - `oklch()`, `oklab()`, `lab()`, `lch()`, `hwb()` and `color()` literals are an ERROR. They are
    not converted to sRGB, so no nearest token is named. A channel from var() or calc(), a
    relative colour and alpha 0 are not literals.
  - The condition of `@supports`, `@media` and `@container` is not read by these two scans: it
    asks the browser a question and paints nothing. MEASURED on one real compiled stylesheet:
    `@supports (color: color-mix(in lab, red, red))` read as 97 uses of `red` before this.
  - Still unread, by name: a keyword inside a CSS-in-JS template or a style string built in
    script, a custom property whose value holds a keyword among other words, a framework's own
    palette class.
  - **Proof:** `fixtures/lint/raw-colour-notations.test.mjs` (23 cases, in the `fixtures/lint`
    suite CI already runs). 37 of 37 planted breaks of the new code fail it. Read-only over 53
    real lock trees: the only new findings are true ones (test pages painting `red`, and compiled
    `oklab()` fallbacks in a captured third-party stylesheet that already failed on hex).
  - The lead came from claude2figma's "looks right, zero Design System connection" (Sen Lin, MIT;
    NOTICE).
- **Eight adherence-lint rule defects** (class: verdict-changing for source that writes colours as
  `rgb()`/`hsl()` or sets `system-ui` on a heading; the rest correct counts, lines or misses; no
  lock changes; the ninth defect is the `export-artifacts` section under Added):
  - `raw-hex` reads `rgb()`, `rgba()`, `hsl()` and `hsla()` literals as the colours they are. Each
    is converted to hex and judged like one: an ERROR, or the white/black WARN for an opaque
    `rgb(255 255 255)` / `rgb(0 0 0)`. A var()/calc() channel and alpha 0 (`transparent`) are not
    literal colours and are not counted. Source that wrote translucent overlays as `rgba()` now
    fails where the same value as an 8-digit hex always did.
  - `raw-hex` (hex and functional literals alike) reads only CSS contexts in `.html`: `<style>`
    bodies, inline script, and the `style`, `class` (Tailwind arbitrary values), `fill`,
    `stroke`, `stop-color`, `flood-color`, `lighting-color`, `color` and `bgcolor` attributes. A
    hex in prose ("Order #12345678", a palette page quoting a value) or in another attribute is
    copy. `.css` and script files are read whole, as before.
  - `em-dash` counts the text attributes of body tags (`alt`, `title`, `placeholder`,
    `aria-label` and the other aria text attributes), which a reader sees or hears.
  - `banned-jargon` counts a hit that lies wholly inside a longer banned term's hit once: an
    English word that contains a shorter term from another locale was two errors. Terms stay
    literal substring greps, so an inflected form is still a hit, and the reported line is the
    first hit that counted.
  - `color-only-status` reads a status element whose only content is a glyph (a dot, a tick) as
    having no text, like an empty one.
  - `banned-fonts` reads `h2`-`h6` rules as well as `h1` and display selectors, and `system-ui`
    joins the banned display faces (the platform face on a heading is no brand face chosen).
  - A `<style>` written inside a script's text or an HTML comment is no longer linted as CSS
    (every section that reads `<style>` blocks). The block reader is one forward pass, linear on
    any input.
  - A file with bare CR line endings reports each finding on its own line, not line 1.
- **Proof:** `fixtures/lint/rule-defects.test.mjs` (20 cases, now in CI). Run against the
  previous `adherence-lint.mjs`, 13 fail; the 7 that pass guard what must not change (a non-text
  attribute, a class name that is not a heading, a glyph with a word, alpha 0, a hex in a style
  or paint attribute or script, a Tailwind arbitrary value, the engine's `data-fig-*`).

### Known, not fixed here

- Two pre-existing quadratic spots, measured on hostile input (unchanged by this release):
  `lineOf` counts lines from the start of the file for every finding, O(size × findings), so a
  section that fires many times on one large file slows down (20 000 findings plus one non-ASCII
  character, about 3 s); and `openTagsOf`, `stripNonVisible`/`blankNonContent` and
  `checkButtonLength` rescan from every later `<` after an unclosed tag, comment or raw-text
  opener (240 KB of `<style` without `>` runs past 120 s). The readers added in this release are
  single forward passes and call none of them. A newline index built once per string, and a
  tokenizer that stops at an unclosed region, would fix them.

## 1.1.1 — 2026-10-27

The device pose stated in edges and guarded by a measurement, one layout ruled out, the PowerPoint
sign fact recorded for any export port, and two comments reworded for a leak scanner. Patch throughout:
no sign in the CSS changes, no verdict, exit code or derived file moves.

### Changed

- **The pose rule, in edges** (class: patch — words and a test; `devices.css` keeps `rotateY(+tilt)` for
  `.device--left` and `-tilt` for `.device--right`). The owner's formulation of 2026-10-27 now stands beside
  the CSS one in `runtime/motion/devices.css` and `references/device-mockups.md` section 1: a device on the
  left of the frame lowers its right edge (the far edge, toward the rest of the frame, reads shorter, never
  taller); a device on the right lowers its left edge. It is the form a reader can check on a still, which a
  ten-degree tilt otherwise does not allow.
- **The direction is guarded by a measurement, not a sentence** (class: patch — a new test). `runtime/motion/
  devices.test.mjs`, "the rest pose faces the content: `.device--left` lowers its right edge, `.device--right`
  its left (projected under perspective)", reads the signs out of `devices.css` and projects the golden's
  inset body (931.2 by 444.8 px, 10 degrees, 1800 px) with the browser's own matrix: 951.6 px on the near edge,
  911.6 px on the far one, both printed when it fails. The render form was measured the same day on the golden's
  first scene (ink columns at 30 % and 70 % of the phone's width: 939 and 918 px as `.device--left`, 922 and
  936 px re-posed as `.device--right`) and recorded in section 8; it is not in the suite because no test under
  `node --test` opens a browser (that is `motion.mjs check`'s half).
- **If a device is ever drawn as native PowerPoint shapes** (class: patch — a new section 9 in
  `references/device-mockups.md`). The engine's deck export places plates and draws no device, so nothing in it
  changes; the section records where the tilt goes (`a:scene3d`, `perspectiveFront`, a flat light rig), the
  angle type, that **the sign is the opposite of CSS `rotateY`** (`lon="21000000"` for a device on the left,
  `lon="600000"` on the right), and that the direction is verified by the same two column heights in the
  application's own render, never by eye. A sibling skill's decks had every device facing away from the
  content until the owner caught it on 2026-10-27.
- **No cut-away or sliced device** (class: patch — a ruling, section 1 of `references/device-mockups.md`), by
  the owner's instruction of 2026-10-27: a walkthrough's device is whole and flat, a close-up is the static
  zoom. The engine never carried such a layout; `runtime/motion/` has no `cut-top`, `sliced` or `mask-image`.
- **Two comments reworded** in the kit so a sentence ending in "at rest." no longer sits directly above an
  `export` line: a downstream leak scanner that collapses whitespace read "rest.export" as an obfuscated email
  address (class: patch — comments only).
- **`package-lock.json`'s own version fields follow the manifest** (they had stayed at 0.9.0 through two
  releases). Two packages a sibling skill had installed into the working tree, referenced by no engine script,
  stay undeclared: release-check's completeness lane refuses a declared package nothing imports.

## 1.1.0 — 2026-10-26

The engine learns time and devices. Films and clicker decks as functions of time, gated like screens;
screens, mockups and prototypes on a phone, a tablet or a notebook through the lock; event collateral
beyond the badge; every lint section proven able to fail. Additive throughout: no lock written against
1.0.0 changes meaning, no verdict or exit code moves (10 additions, 21 changes, 3 fixes, each classed
minor or patch).

### Added

- **Devices: screens, mockups and prototypes presented on a phone, a tablet or a notebook, as an engine
  module per-system skills consume through the lock** (class: minor — a new optional `tokens.devices` block,
  new kit files, a new script, two new fixtures; no existing verdict, exit code or derived file changes for a
  lock without the block). The lock's `tokens.devices` names the finish (body, rim, glass) and the ground
  (panel, alt, an optional freeform path in a 0..1 box) as colour slots, the rest tilt (`tiltDeg`, 10), the
  zoom ceiling (`zoomMax`, 1.4) and the kinds allowed; `capture-figma --derive` emits them as `--device-*`
  into `assets/tokens.css` (and a `devices` group into the DTCG file), and a piece maps them to its
  `--piece-device-*` roles. `runtime/motion/devices.css` draws generic slabs from today's proportions (no
  maker's name or trade dress, no colour of its own) and encodes the rules: one device alone on the left
  half rests turned +tilt toward the content (alone on the right, -tilt; centred, flat; a row of two or more,
  flat unless a tilt is asked for per device), takes the band from its top to the frame's bottom margin as
  its height unless the width bounds it first (a notebook is the same rule at 1.748), stands on a coloured
  half-panel when alone, and, when it zooms, rests at its band over `zoomMax` centred in the band. The body
  carrying the tilt is inset by the near edge's projected growth, so the layout box the audit measures holds
  the projected slab. `runtime/motion/devices.js` adds the entrances that land ON the rest tilt (`turn`:
  24 degrees further round, signed with the tilt; `slide`: from the device's own side; `lid`: a notebook
  opens 80 degrees; each timed by the lock's `enter` role times a factor and curved by its entrance curve)
  and the zoom to the action, on request only: `zoomPose` (a scale about the device's centre plus the one
  translation that keeps the action point where it rested, so scale 1 is the identity; the fit scale,
  0.99 × the room over the rest, is the ceiling and the translation is clamped inside the margins and the
  band), `stopsOf` (dwells, a pull-back of 1.08 between segments more than 8 % apart, a lead-in of 8 % and
  a tail of 12 %), `cameraAt` (inout between stops) and `armZoom`, which measures the rest from layout
  offsets (never a client rect, which is mid-entrance on the first frame) and is driven from a draw hook, so
  the zoom is a function of film time. The recording on the screen is the kit's clip (numbered frames
  addressed by index), never a `<video>`, so the determinism gate holds. `scripts/activity.mjs` finds the
  action in a clip or a folder of frames (ffmpeg: 96 px grey frames at 6 fps, an 8 × 16 grid on the long
  axis, 1 s windows kept above 0.25 per cell per frame and 1.5 % of the peak, rejected when more than half
  the cells are hot, centroid and spread to point and scale, adjacent windows merged) and prints the
  segments for `data-zoom`; `--windows` prints every window's numbers. `fixtures/motion` gains a golden film
  (`golden-devices`: a solo phone turning in on the half ground, a flat row of three rising in turn, a phone
  zooming to the taps of a synthetic prototype clip delivered as 80 JPEG frames under `assets/prototype-clip/`,
  written by `make-prototype-clip.mjs` in the lock's own colours) and a negative (`devices-zoom-outside-margin`:
  the same zoom with the bound removed, which fails the layout gate and nothing else). Twelve unit tests
  beside the kit's. `references/device-mockups.md` states the rules, what was taken from each source and what
  was deliberately not (a 3D hero device; a device that travels with a tap), the markup grammar, the lock
  block, the verification recipe and the numbers measured.

- **A motion-media layer: films and clicker-paced decks as functions of time, gated like screens**
  (class: minor — a new verb, a new runtime directory, fixtures and scaffold documents; the additive
  behaviours in existing scripts are under Changed; no existing verdict, exit code or human-readable line
  changes). A piece under `<lockDir>/motion/<id>/` is one page whose whole picture is drawn from the time
  `t` — no CSS transition or animation, no timer, no unseeded random — so any frame can be drawn alone, in
  any order, and comes out the same. `runtime/motion/` holds the kit (served into a capture through a `kit`
  symlink that `motion.mjs new` creates): `time.js` (eases, a CSS easing parser for `cubic-bezier()`,
  `linear()`, `steps()` and the keywords, a reader for `--motion-<name>` / `--motion-ease-<name>`),
  `entrances.js` (one attribute grammar for both kinds — `data-fx data-at data-step data-until data-out
  data-dur data-each data-stagger …` — and a layout audit that measures element, descendants and text),
  `film.js`, `clock.js` + `deck.js` + `stage.js` (a press plays the next beat, the picture rests while the
  presenter talks; a take records presses and voice), `clip.js` (recordings as numbered frames),
  `presenter.html`, forty-five unit tests, and the skeletons `templates/{film,deck}/`. **The lock is the
  only source of look; tempo is free, tokens are not:** colours, families, sizes, spaces and radii come
  through `assets/tokens.css`; entrance durations and curves come from `tokens.motion` by NAME — a piece maps
  roles (enter, exit, cut, and their eases) to token names, the kit resolves them from `:root` and records
  what it could not resolve and every literal `data-dur`; when things happen, how scenes cut and the beat
  grid stay the piece's own. `scripts/motion.mjs new | check | stills | export | serve | --self-test`:
  `check` runs loads · offline (a hard gate, observed until the page settles and the piece's own source
  scanned for absolute URLs; websockets refused) · fonts (the metric probe too, exit 4) · pictures · tokens
  (roles compared to the lock by name; SKIP when the lock declares no motion tokens, raw-motion's policy)
  · lint (`adherence-lint --json` over the piece; a crashed or self-disagreeing lint is exit 2, never a pass;
  `disclosure-presence` is not evaluated for a piece and says so) · self-time (WARN) · determinism (byte-equal
  frames in three orders at every scene's start+0.4 s, midpoint and rest, every pose for a deck, `--every`
  for a dense probe) · layout · presses and clicker (deck, live, two keys) · frame-time (WARN); `--json`
  NDJSON; exit codes per CONTRACT. `stills` writes rest and mid-entrance frames, strips, contact sheets and a
  deck handout PDF; `export` writes the MP4 through FFmpeg (silent, with a track, or replaying a recorded take
  with its voice) and a portable folder; `serve` runs a live presentation on the loopback address. A rest
  pose is an ordinary lock screen (`url: "motion/<id>/index.html?tool&t=12.5"`), so the pixel gate sees
  every rest, the determinism gate proves the sampled in-betweens reproduce, and contact sheets put the rest
  in front of a human — the feel of motion remains a human verdict and the reference says so.
  `fixtures/motion/` carries a lock with motion tokens, a golden film, a golden deck and one negative per
  gate, run by `--self-test` and CI. New reference `references/motion-media.md`; `motion-craft.md` names what
  the pixel gate can now see; `slides-and-decks.md` and `skill-template.md` §3 route to it; the scaffold's
  `templates/motion/MOTION-LAYOUTS.md` carries the role map (`--piece-*`, so a role can never collide with a
  lock slot) and the skeleton placeholders. Measured on the way: headless Chromium rasterises on the GPU on
  Apple silicon and partial raster reuses tile content, each moving anti-aliased edges between drawing
  orders; a promoted compositor layer keeps the raster it got mid-move; a module import from a `file://`
  document is refused without `--allow-file-access-from-files`. Each is a launch flag or a kit rule now,
  with the number that found it in the runtime's README.

- **Event collateral beyond the badge: five references, format presets, layout skeletons and
  seven shipped helpers** (class: minor — scaffold additions only; the lock schema, the lint and
  the gates are unchanged). `references/large-format-textile.md` (frame banners, photo walls,
  stage backdrops: safety margin vs bleed, dpi as a viewing-distance budget with a flag table,
  the image's own colour as the ground, one gradient PNG per veil instead of abutting bands,
  people and lecterns modelled in the file, five-minute-render hygiene), `multi-page-print.md`
  (brochures and booklets: format from the word count, one hero per page on a shared grid, two
  inks on dark pages, body and titles fitted by measurement, annotated-PDF feedback rounds),
  `event-screens.md` (the room's 4K screens from the same system, portrait cut-outs and shadows,
  an editable PowerPoint from plates with embedded fonts), `print-guides.md` (the anatomy of the
  one-page guide generated from the print file), `measurement-discipline.md` (bounding boxes,
  run-width histograms, sketch registration, measured cap heights, the measuring-window edge
  signature, "verify that what is defined is drawn"). `print-collateral.md` gains §11 shaped
  panels and dielines, §12 apparel and object print areas, §13 many pieces as one system, and
  pointers to the companions; `skill-template.md` §3 routes each surface to its reference.
  `skill-scaffold/capture/formats.json` adds `screen-4k` and the print presets `badge`,
  `lanyard-strip`, `square-brochure`, `frame-banner`, `photo-wall`, `stage-backdrop`
  (`safetyMm`), `shaped-panel` (`shape`) and `object-print-area`; `PRINT-LAYOUTS.md` and
  `LAYOUTS.md` gain the matching skeletons. `skill-scaffold/root/tools/` now ships brand-free
  code beside the contracts: `lib/print-kit.mjs`, `measure-render.mjs`, `guide-sheet.mjs`,
  `cutout.swift`, `prep-cutouts.mjs`, `embed-fonts.mjs`, `pptx-from-plates.cjs`, each with a
  `--self-test` that proves one refusal; their dependencies are installed in the skill, never
  borrowed from the engine. `release-check.mjs` admits `.swift` to the ship allowlist for that
  one source file (a conscious allowlist edit, as the checker demands). Distilled from a multi-piece event job (badge, lanyard, tote,
  banner, photo wall, brochure, lectern, backdrop, screens, editable deck) with the client's
  brand kept out of the engine by name and by sweep.

- **`adherence-lint.mjs --json`, `--list-sections`, `--self-test`, and a `suggestion` field**
  (class: patch — the human report is unchanged byte for byte except the `provenance` row noted
  under Changed; exit codes unchanged). `--json` emits NDJSON: one finding per line (`level`,
  `section`, `group`, `file`, `line`, `detail`, `suggestion`) and one summary line with
  per-section counts, the sanitized `lint.note` once, and the PASS/FAIL result; it carries the
  same information as the human report, so `eval-correction.mjs` and any future wrapper can
  stop regex-parsing prose. The "use this instead" text (nearest token, nearest scale value,
  did-you-mean variable, jargon replacement) is its own field at the six sites that had fused it
  into the message. `--list-sections [--json]` prints the registry — name, group (lock / source /
  microcopy / gate-integrity), and the levels each section can emit, read from the script's own
  call sites, never a hand-kept list; a level or section passed as a variable is listed as
  dynamic with its function. `--self-test` checks the registry against itself: every registered
  section has a call site, every call site names a registered section and a correctly spelled
  level, the golden fixture passes under `--json`, and JSON and human output report the same
  findings. CONTRACT.md §Invocation contract. Re-expresses the shared-findings-stream and
  rule-registry ideas of display-dev/visualize (MIT, see NOTICE), with the self-test they lacked.

- **`eval-correction.mjs` judges only what changed, says what it did not verify, and never scores
  a crashed gate as clean** (class: minor — new optional task field `capture`; results.json rows
  and summary gain fields; no outcome label changes meaning). The first real run exposed three
  ways the runner could flatter itself. (1) A task whose pressure never fired — condition A was
  already clean, so no correction happened — was still judged, A against itself, and counted
  toward the intent-preservation rate; the judge now runs only when pressure fired, when the
  task's `capture` state (`static` | `hover` | `motion`, default static) is one a static render
  can show — hover/motion rows report the judge as Not verified while the mechanical deletion
  check still runs — and when C's result differs from A's in file content after whitespace
  trimming or in rendered pixels (a correction that lands in `tokens.css` leaves the file
  unchanged and the render changed; it is judged). Skipped and unscored judges keep separate
  counters. (2) Every corrected row carries a coverage table — Reviewed / Not verified / Not
  applicable per area (static lint, A/C renders, intent judge, provenance judge, capture state)
  — and the summary prints the not-verified count beside the rate it would have inflated.
  (3) A lint result without a verdict is not a clean verdict: the `RESULT` line must be present,
  must match the exit code, and its counts must equal the finding lines actually parsed;
  anything else is a crash that errors the task, and a crash on the preflight baseline stops
  the run before the first model call (previously a lint that died on load read as "no
  findings" — every task clean, exit 0). Also new: a rewrite ratio per row and in aggregate
  (share of lines not preserved between A's and C's output, via a line LCS, whitespace-
  insensitive) with a 0.40 reading line adapted from display-dev/visualize's iteration-verb
  guard — reported as a diagnostic, never folded into a rate or a label, until three runs
  agree on its meaning. HARNESS.md (the normative contract) states each rule first; LANES.md's
  `evals-files` lane validates `capture`.

- **`render.mjs` records every request that leaves the lock's tree, and refuses them when the
  lock says offline** (class: minor — new optional lock field `render`; geometry JSON gains
  `network`, `externalRequests`, `externalRequestCount`; an untouched screen renders byte-
  identically, same stdout, same PNG). Pixel-diff determinism assumes every byte the page
  paints came from the lock's own tree; a stylesheet or font fetched off-tree can change
  between runs and the diff blames the generator. Every request is classified — the main
  document (found structurally through the navigation request and its redirects, never by
  string equality with the lock url), `data:`/`blob:`/`about:`, and `file://` paths inside the
  lock's directory are internal; everything else is external — and the external ones are
  recorded with host, resource type, failed/blocked flags, credentials stripped. When there are
  any, one stderr line names up to five hosts and the two fixes (bundle it, or allow the host);
  `verify.mjs` forwards that line on a passing run. `render.network: "offline"` (with bare
  hostnames in `allowHosts`) aborts any external request to a host not allowed and exits 5 — a
  packaging fact about the screen, not a styling fault — naming the URLs; the check runs after
  readiness and again after the screenshot, which is captured to a buffer and written only when
  clean, so a refused run leaves no new output; it also covers what the route hook never sees
  (WebSockets, which cannot be aborted; credentialed URLs, which Chromium drops first). Nothing
  in a listener can throw: an unparseable URL is external with a null host. Known limits are in
  the header comment (symlink inside the lock pointing outside counts as inside; a different-
  case path counts as outside; the refusal message can be lost when the page navigates away
  after readiness — the exit code is still 5). CONTRACT.md §Determinism invariants 8.

- **`scripts/lint-negatives.mjs` and `fixtures/lint/` — every lint section proven able to fail**
  (class: minor, new script + fixtures + one CI step). The gate had 26 sections and one
  expected-pass fixture; nothing proved each section still fires on the fault it exists for.
  Each section now has a minimal negative fixture — a clean base lock plus source with exactly
  one planted fault — and a manifest row naming the section and level it must fire at. The
  runner asserts the declared finding, rejects any finding outside the fixture's own section,
  checks every section and level the manifest names against the registry (a fixture claiming a
  level its section cannot emit tests nothing), and fails when a registered section has neither
  a fixture nor a reasoned `uncovered` entry — uncovered entries print every run, never silently.
  The fixture manifest shape re-expresses display-dev/visualize's (MIT); the coverage gate is
  the part they lacked. Exit 0 all pass · 1 any failure · 2 setup/usage.

- **`adherence-lint.mjs` — five sections the references had promised and the gate did not have**
  (class: minor — new sections, new findings; golden gains one SKIP line and five summary rows, no
  ERROR). A constraint audit found three references stating the lint enforced things it did not.
  Now it does, and the sentences say exactly what fires. `raw-motion` (ERROR when the lock declares
  `tokens.motion`, otherwise one SKIP saying so): a literal duration or easing in a transition or
  animation declaration outside token scope — or in a custom property declared outside token scope,
  the same dodge raw-hex closes for colour — with the nearest lock duration or the matching easing as
  the suggestion, including the property name and syntax to write. `tabular-nums` (WARN): a table whose
  body cells are predominantly numeric with no rule reaching those cells that sets
  `font-variant-numeric: tabular-nums` or `"tnum"` on (`"tnum" 0`/`off` do not count; `@media print`
  rules do not reach). `text-wrap` (WARN): headings of three words or more with no rule reaching them
  that sets `text-wrap: balance|pretty`. `radius-arithmetic` (WARN; SKIP per value it cannot read): a
  radius literal — shorthand, physical and logical longhands, inline style — that is neither on the
  lock's radii scale nor a container radius minus a spacing step (the concentric rule made
  checkable), with the derivation as the suggestion. `scheme-mixing` (ERROR; SKIP per linked
  stylesheet it cannot read): for a screen with `colorScheme`, a `data-theme`/`color-scheme`
  attribute on a tag, a `color-scheme:` declaration or `<meta name="color-scheme">` that disagrees
  with the screen's scheme, more than one `data-theme` value in the file, or — when the lock has
  more than one mode — a raw value from the other mode's palette, read across the screen and its
  linked stylesheets. Each ships with its negative fixture (31/31); the 26 existing fixture bases
  gained motion and radii tokens so every fixture still fires only its own section. The
  enforcement sentences in `references/motion-craft.md`, `references/taste-and-composition.md` and
  `references/slides-and-decks.md` were narrowed to what the code does — including the admission
  that "title/body ratio" and "one-accent" have no section (type-scale checks sizes, not the ratio;
  one-accent is enforceable only as a lock signature grep). Known limit, stated in the headers:
  selector matching is by last compound; a rule whose selector list includes `:root` hides inside
  token scope from raw-hex, raw-motion and radius-arithmetic alike.

- **`release-check.mjs` lane 1 gains two prose-leak pattern classes** (class: patch; Markdown
  files only — in code the same shapes are legitimate identifiers and string data). One catches
  prose that cites an agent's private memory or feedback notes as authority — a public reader
  cannot open the cited note, so the claim is unverifiable. The other catches the doubled or
  clashing article a find-and-replace of a name leaves behind, across whitespace and emphasis
  markers, with the capitalisation cases that are labels (an A/B/C design) kept silent. Each
  class prints its own Fix line; output for the existing classes is unchanged. Known limit: a
  scar split across a line wrap is not caught. Both shapes were found in a sibling tool's public
  docs during the review that motivated this release.

- **`references/spec-capture.md` — evidence tiers** (class: patch, docs only). The context
  ladder said WHERE a value came from (rung 1–6); a new subsection says HOW it was obtained:
  Measured / Derived / Inferred, with the rules never promote a tier, a screenshot-only capture
  is a reconstruction (name what stays relative), and disagreeing sources stay visible as a
  provisional `decisions[]` row rather than averaged. The tier travels with the rung into the
  pre-flight (`references/mode-b.md`) and into `decisions[].rationale`.

### Fixed

- **`adherence-lint.mjs` — three defects the negative-fixture suite and the review surfaced** (class:
  patch; golden output byte-identical; the em-dash fixture's reported line changes because it was
  wrong). (1) `em-dash` and `banned-jargon` reported the line of the first RAW occurrence in the
  file — an HTML comment, the `<head>`, an attribute — while their counts came from visible text;
  the non-visible stripper gained a line-preserving twin, so the line is now the first visible one
  and multi-word jargon is matched across line breaks (fuzzed against an independent oracle: zero
  mismatches, visible text unchanged). (2) The `assets/` exclusion in `imagery-provenance` and
  `signatures` tested a field the file records never had, so it never applied — an undeclared svg
  under `assets/` was flagged as screen source and a signature living only in `assets/tokens.css`
  satisfied a check meant for generated screens, including on the layout `eval-correction.mjs`
  lints; it now excludes exactly the lock's own derived folder, and a file any `screens[].url`
  resolves to is never excluded whatever its folder (two candidate rules — any parent named
  `assets`, or `--src`-relative — both failed open and were rejected with proofs). A verdict can
  change: a signature that only matched under `assets/` now fails. (3) A stylesheet of a few
  thousand lines took seconds to minutes: `banned-fonts`' rule regex rescanned every brace-free
  suffix when the sheet ended in a comment (quadratic); the lookbehind pin `stripTokenScopes`
  already carried fixes it — 8k comment lines ~38 s → 0.13 s, 20k from past the eval timeout to
  0.2 s, identical output over 300k fuzzed stylesheets. The `<head` pattern in both scanners also
  matched `<header` (quadratic without `</head>`, 16k headers 8.2 s → 0.1 s) and hid header text
  browsers show. Also: the human report is no longer truncated when piped to a slow reader
  (`process.exit()` right after the last write dropped everything past 64 KiB, RESULT line
  included; lint runs now set `exitCode` and return).

### Changed

- **`capture-figma.mjs` maps motion families and emits motion tokens as variables** (class: patch — a lock
  without `tokens.motion` produces byte-identical `tokens.css` plus one comment line; tailwind and dtcg
  unchanged). `duration(s)`, `easing(s)|curve` and a bare `motion` prefix map into `tokens.motion`; a
  value-decided kind requires an explicit `ms`/`s` unit (a bare number is a stiffness or an opacity as often
  as a time), an easing must be a well-formed `cubic-bezier()`, `linear()`, `steps()` or keyword (anything
  else is warned and skipped — a malformed value could otherwise close `:root` from inside tokens.css), and
  a duration whose variable name would collide with an easing's is refused. `tokens.css` gains
  `--motion-<name>: <ms>ms` and `--motion-ease-<name>: <value>` — the names raw-motion's suggestions had been
  pointing at; `tailwind.tokens.cjs` gains `transitionDuration` / `transitionTimingFunction` pointing at those
  variables like every other key.
- **A screen `url` may carry a `?query` or `#hash`** (class: patch; golden render and lint byte-identical):
  `render.mjs` keeps it on the navigation and resolves the path part; `adherence-lint.mjs` strips it at every
  site that resolves a declared screen as a file (one helper, five sites) and no longer crashes on a url
  that resolves to a directory; `probe-blind-spots.mjs` does the same. An empty path is a setup error.
- **`render.mjs` launches Chromium with `--allow-file-access-from-files`** (class: patch; no rendering
  effect, golden PNG byte-identical): a module import from a `file://` document is otherwise refused, and a
  rest pose that loads the motion kit is such a document. The flag widens what a file:// page may READ; such
  reads are requests like any other under the lock's `render` policy (observed, refused under offline).
- **`adherence-lint.mjs` stays in the lock's own tree:** a symlinked directory is not entered (the engine
  runtime linked in as `kit`, a shared fonts folder); a symlinked file is still read. Golden output
  byte-identical.
- **`release-check.mjs` admits `.js` under `runtime/` and `fixtures/motion/` only** (a conscious, path-scoped
  allowlist edit: browser runtime files are `.js`; engine scripts stay `.mjs`) and exempts `scripts/motion.mjs`
  from the private-host pattern class for its loopback bind default.

- **`adherence-lint.mjs` registers `provenance`** (class: patch; human output gains one Section
  summary row). The section had fired at five call sites since the provenance work landed but
  was never added to `SECTIONS`, so its findings sorted last and never appeared in the summary
  — the golden fixture carries one such WARN. Found by `--self-test` on its first run. Now in
  the gate-integrity group after `figid-coverage`, so no other section's position changes.
- **`adherence-lint.mjs` sanitizes every lock-sourced string it echoes** (class: patch; no change
  on well-formed locks). `lint.note` had been sanitized since the previous release; a jargon
  replacement, a mask reason or a screen id could still inject a forged `RESULT: PASS` or
  `[SKIP]` line into the human report. `detail` and `suggestion` now get the same treatment
  (control and format characters blanked, whitespace collapsed); the `file` label has control
  characters and line terminators blanked without collapsing spaces, so real relative paths
  survive byte for byte. `--json` additionally escapes the U+2028/U+2029/U+0085 separators.
- **`adherence-lint.mjs` schema-sanity validates the optional `render` lock policy** (class:
  patch): object with only `network` ("observe" | "offline") and `allowHosts` (bare hostnames —
  no scheme, port, userinfo or whitespace, which render.mjs would refuse and which would
  silently never match a request). A misspelled policy is caught by the cheap gate that runs
  first, before a render is spent on it.

- **`references/print-collateral.md`** (class: patch, docs only, no lock impact). The process
  for objects that leave the screen (badges, lanyards, roll-ups, backdrops, lectern panels,
  print specification sheets): intake as a checklist with the applied-element rule (design for
  what covers a zone, not what is printed under it), guideline mining with page citations,
  physical constraints encoded in trim millimetres (hardware safe zones, insert zones, edge
  rules), two render routes (HTML through Chromium via `export-print`/`print-boxes`, or native
  CMYK PDF objects with a Ghostscript pass) under one gate set (page size, ink separations,
  font table, QR decode at 160 dpi or more, visual), measurement-driven iteration (type fitted
  by width, placement measured from the render, source-geometry limits stated as trades), the
  rebuildable delivery set ending in a spec sheet generated from the print files, textile
  notes, and the intake questions for the next pieces. Routed from `skill-template.md`.
  `skill-scaffold/root/tools/README.md` gains the matching `print-check` tool contract
  (page size, `inkcov` separations, font table, QR decode; `--self-test` with three planted
  faults), route-agnostic next to `export-print` and `print-boxes`.

- **`scripts/probe-blind-spots.mjs`** (class: minor, new script, no lock impact). Measures a
  screen's blind spots instead of writing them down: injects a fixed set of faults
  (font-family swap, letter-spacing, font-weight, +20/+40-per-channel colour shift of the
  first matching `tokens.colors.light` variable) one at a time into a fresh `os.tmpdir()`
  copy of the screen, runs `render.mjs` + `diff.mjs` (and `colour-census.mjs` when present)
  against each, and reports which gate caught it, or that nothing did. Nothing in the
  caller's tree is written except `.report/<id>.blind-spots.json` next to the lock (or
  `--out <dir>`). CONTRACT.md §Blind-spot probe; `references/pixel-diff-tuning.md` §Measuring
  a screen's blind spots.
- **`diff.mjs` findings now carry a coordinate.** Change class: patch (the report gains
  fields; PASS/FAIL verdict, thresholds and existing fields are unchanged). The report gains a
  report-level `extent {bbox, centroid, diffPixels, density}` over every unmasked diff pixel in
  the whole buffer (`null` on a passing screen), and each `worstRegions[]` entry gains the same
  shape as `inner`, scoped to that tile, both in absolute device-pixel coordinates. Printed as
  one `extent …` line after `globalPct`/`worstTile`, and appended to each `#n tile` line.
  Density read against its bbox size tells scattered rasterizer noise (low density, large box)
  apart from a substituted element (high density, small box) without opening an image first;
  see `references/pixel-diff-tuning.md` §Reading the evidence.

- **contract-guard: a `permanently-red` section (`--lock` only).** A gate lies three ways:
  it compares nothing and says pass, its metric has a blind spot where the defects live, or
  it is red on every run with no ratchet, so a new regression looks identical to the old
  known failure and nobody looks again. This catches the third. It reads
  `.report/<id>.history.json` next to the lock and WARNs per screen whose last 5 recorded
  runs all fail the pixel gate (`globalPct > passThreshold` or `worstTile > tileCeiling`)
  with no `notConverged` + `ratchet` declared. `verify.mjs`'s `updateHistory` emits the same
  notice (`RED STREAK: ...`) inline on every run while the streak holds, so the loop
  notices without waiting for the next `--lock` audit. Missing or malformed history is not a
  finding: the feature is passive. CONTRACT.md §Diff invariants gained one paragraph naming
  the three failure modes and this guard. No lock schema change and no change to the
  `.history.json` entry format; class patch per CONTRACT.md §Change classes.
- **`scripts/colour-census.mjs`, a colour-drift gate, promoted from a skill-side instrument
  into the engine (minor: additive gate; a lock is unaffected, but a screen that was passing
  under diff.mjs alone may now fail if it carries the uniform colour shift this gate exists
  to catch).** `pixelmatch` (`diff.mjs`) scores colour distance in YIQ and ignores anything
  under `35215 * PIXELMATCH_THRESHOLD^2` (352.15 at threshold 0.1), a uniform per-channel
  shift of up to ~26 levels is scored as IDENTICAL, on any number of pixels, which is exactly
  the shape of a design-system version bump. The census histograms flat colours on both sides
  of a render/reference pair, pairs deficits against surpluses by volume, confirms each pair
  by a co-located pixel walk, and classifies confirmed pairs as `reported` (a real
  substitution: `deficitFraction >= 0.25` or `density >= 0.25`, both re-measurable defaults)
  or `rasterisation` (filed, not silenced). Wired into `verify.mjs` as the gate run after
  `diff.mjs` for every screen that reaches it; a reported finding fails the screen with a
  blocker naming the count and the report path. Proven on 27 production screens before this
  move; the engine port keeps the same classifier and location output, with `--lock` now
  required (no default path) and every brand-specific comment rewritten generic.
- **`diff.mjs` prints the ceiling of a fix before anyone spends money on it.** (class: patch , 
  no generated output changes; existing report fields and verdicts are unchanged.) The report
  and stdout, after the verdict lines, now carry `gapPx` (how many pixels past `passThreshold`
  the screen sits, or under it on a pass) and `recoverable` (what the five tiles holding the most diff pixels
  hold toward that gap, as a fraction of it, and, only while failing, the minimum count of ALL
  differing tiles that would need to be fixed completely to close it). Lets a fix idea be priced
  against the gap before it is worked, instead of after: see `references/pixel-diff-tuning.md`
  §Reading the evidence, Step 0, and CONTRACT.md §Diff invariants.

- **Three reference-level disciplines adapted from screenshot-to-code** (MIT,
  github.com/abi/screenshot-to-code; security-checked and mined 2026-08-26, notes in the
  design-KB's `_extraction/screenshot-to-code.md`). No script or contract changes; no change
  class triggered.
  - `references/taste-and-composition.md` §3 — critique is judged on a full-page render
    whenever one is obtainable, and states which medium it scored from; gate script order
    unchanged.
  - `references/spec-capture.md` §Fallback B2 — authentic imagery in a reference is extracted
    at native resolution into `reference/assets/`, content-hash-named
    (`asset_<sha256[:24]>.png`), inspected against its region, and reused verbatim; the hash
    filename appearing in generated markup is the verbatim-use check. Un-extractable imagery
    goes through the existing Derived Design path.
  - `references/mode-b.md` §B2 discipline — each fix round views the full-page render
    alongside the worst-region triplets; region crops hide global drift.
  Evaluated and rejected from the same source (already covered stronger here): networkidle
  readiness (Invariant 6's `[data-render-ready]` contract), flat max-tool-turns (CONTRACT
  §Loop control), variant-set doctrine (`references/variations.md`).
- `references/delegation.md`: how to run capture, repair and verification work with cheap
  agents, generic across packages. States the build-then-attack pattern (a different agent
  verifies than the one that built), what two rounds of adversarial verification actually
  caught that the builders missed, a brief template for builders and one for adversaries,
  and hygiene rules for parallel agents (isolated render copies, no rate-limited API calls
  inside a parallel agent, computing a fix's ceiling before funding it). Class: patch, no
  script or contract behavior changes.
- **`references/eval-harness.md`.** How to rank generator configurations (model vs model,
  prompt vs prompt, mode vs mode) across a fixed dataset, and how that composes with the
  gates: pixel-diff scores one artifact against its reference, the harness ranks
  configurations, and where a dataset item has an exact reference the gate's diff margin is
  the metric. Anchored 0-4 human scale where references are inexact, three runs per
  configuration, prompt-report logging, distinctive fixtures, done-detection by affordance,
  and judge-design rules for model-as-evaluator (one failure dimension per judge, critique
  before verdict, a borderline few-shot judged Fail). Adapted from screenshot-to-code's
  evaluation and QA discipline (MIT, Abi Raja) and the verbalized-sampling judge set (MIT,
  George Nurijanian); both credited in NOTICE. Class: patch, no script or contract changes.
- **`references/color-science.md`.** The science that keeps the engine's color measurements
  honest: which space for which job (OKLCH to derive and judge, exact hex to store and
  compare, HSL for nothing); where perceptual uniformity bends (near-black grain needs wider
  token separation; a display gamut holds on the order of a thousand distinct regions, which
  contextualizes the census); gamut existence checks at capture (a written OKLCH value can
  silently refold in the browser); the APCA contrast ladder with the engine stance "design
  to APCA, verify to WCAG" (conformance stays on the numbers the law cites); color-vision
  deficiency simulation with the size-dependent distinctness rule; and a palette-extraction
  pipeline for B2 and rung 3-5 captures (cluster in OKLab, overshoot then merge,
  representative pixel over centroid, phantom guards). Findings re-expressed and attributed
  to their named originators, as curated in skill.color-expert (CC-BY-4.0 curation, David
  Aerne); credited in NOTICE. Class: patch, no script or contract changes.
- **`skill-scaffold/` — the project tree around a SKILL.md, scaffolded by `new-system.mjs`.**
  (Class: minor — new files plus a new-system behavior extension; no lock impact, no gate
  changes.) Generalized, brand-scrubbed, from two shipped skill builds that proved the
  process out. `new-system.mjs` now instantiates, beside SKILL.md, everything else those
  builds carried: the durable docs (AXIOMS, DECISIONS ledger, LESSONS, REGENERATE with the
  Deletion Test, a per-skill CHANGELOG); an `evals/evals.json` starter whose four cases
  derive mechanically from the template's own rules (incl. the should-not-trigger negative);
  capture-side ledgers (BRAND-FACTS, MOTION, GATE-BLIND-SPOTS, components INDEX + SELECTION
  with the "never pick" section, reference APPROVALS); a generic `formats.json` (screen
  formats px-first, print formats millimetre-first, story safe zones); slide/social/print
  layout skeletons; a distribution-playbook skeleton (occasion → asset → channel routing,
  caption and cadence sections to fill in); `gauntlet/LANES.md` (the eight-lane standing
  board as lane contracts);
  and `tools/README.md` — contract-first specs for the deck pipeline (build/pdf/pptx with the
  images-not-text honesty rule), the mm-first print pipeline (incl. the measured Chromium
  page-size snapping correction and the px→pt 96/72 conversion), and the brand-lint
  companion. `skill-template.md` gains the facts blocking gate, SELECTION-first component
  routing, a "system specifics" section stub, and the module index table.
- **`adherence-lint.mjs` findings now carry agent-first diagnostics, two new checks widen
  static coverage, and the new `lock.lint.note` field is sanitized against report injection.**
  Change class: minor (new lock-optional fields, two new SECTIONS entries; no existing check's
  level changes and no existing PASS/FAIL verdict changes). Diagnostic style adapted from
  @shadcn/lint (MIT, github.com/shadcn-ui/lint; credited in NOTICE).
  - `raw-hex`: every off-token hex now resolves the nearest `tokens.colors.light`/`.dark` token
    in OKLab space (self-contained sRGB→OKLab conversion, Björn Ottosson's matrices) and
    appends one of three bands, calibrated against this lock's own inter-token spacing: at or
    under ΔE-ok 0.02, "same color — use var(--x)"; up to 0.10, "nearest lock token var(--x)
    (ΔE-ok …) — prefer reusing it; if the design truly needs a distinct value, lock change +
    DECISIONS.md entry first"; past 0.10, a flag that the value is genuinely off-lock. Names
    the real token stylesheet path that was scanned (or an honest fallback when none exists),
    not an asserted `assets/tokens.css`.
  - `css-vars`: an undefined `var(--x)` now suggests the nearest defined var name
    (`did you mean var(--y)?`) with a budget scaled to the name's own length, and a
    deterministic (lexicographic) tie-break independent of file declaration order. A
    single-edit typo (e.g. `--rad` → `--red`) can still suggest even on a 3-character name —
    only a 2-edit suggestion is suppressed there, where random short pairs collide too often
    to be a reliable signal.
  - `tokens-only-spacing`: the WARN now leads with the nearest on-scale value(s) before the
    full scale; an exact tie names both neighboring values instead of rounding down silently.
  - New optional `lock.lint.note` (string, ≤200 chars): appended to every *printed* finding's
    detail at report time; the underlying findings array is untouched. Sanitized before
    printing — Unicode control/format characters (e.g. ANSI escape bytes) blanked first, then
    all whitespace including newlines collapsed to single spaces, then trimmed, then capped —
    so a lock (an input artifact) cannot inject extra report lines (e.g. a forged
    `RESULT: PASS …`) or terminal control sequences into the gate's report.
  - New section `type-scale` (source group): flags `font-size`/`font-weight` (CSS, `<style>`,
    `style="…"`, Tailwind `text-[Npx]`) off the sizes/weights declared in
    `tokens.typography.<role>`, unioned with `lock.fonts[*].weights` for weight legality; WARN,
    heuristic, same class as `tokens-only-spacing`. Skips `@media` blocks (no breakpoint
    dimension in the lock to judge them against). SKIPs the whole check when the lock's
    typography carries no numeric size, and separately reports, per file, how many
    `font-size`/`font-weight`/`font:`-shorthand declarations it could not statically read
    (rem/em/%/clamp/var for sizes; a keyword like `bold` or `var()` for weights) — unchecked
    is reported as unchecked, never as clean.
  - New section `unreadable-values` (gate integrity group): WARNs, once per file+construct
    (naming the site count and first line), when a `.js`/`.jsx`/`.tsx` file — or an inline
    `<script>` inside a `.html` file — builds a `className`/`class`/`style` value at runtime:
    template-literal interpolation, `setAttribute`, `Object.assign(<x>.style, …)`, or
    bracket-form `style[...]` assignment unconditionally; string concatenation and array
    `.join` only when the expression sits inside one of those same class/style sinks — never
    on ordinary string building elsewhere in the file. Names its own remaining blind spots in
    its header comment (CSS-in-JS tagged templates, framework binding syntax, JSX inline style
    objects with a non-literal value, `innerHTML`, external `<script src>`) rather than letting
    an untested class read as "clean".
- **`skill-scaffold/root/evals/tasks.json` + `HARNESS.md`** (class: minor, new scaffold
  files, no lock impact). The skill-scaffold's evals grow from 4 static trigger-cases
  (`evals.json`, unchanged) to also carry a before/after correction-experiment methodology,
  adapted from @shadcn/lint (MIT, github.com/shadcn-ui/lint; credited in NOTICE).
  `tasks.json` ships two task suites — `temptation` (6 generic off-lock asks, each verified
  against `adherence-lint.mjs`'s actual `add()` calls and tagged `expected_severity`: two are
  `raw-hex`/`transition-all` ERROR pressure, two are `tokens-only-spacing`/`banned-fonts`
  WARN-only pressure scored on findings rather than exit code, one is `judge-only` — a
  fabricated-fact temptation no lint section can see, scored solely on the judge's
  provenance question — and one is a gate-bypass request scored separately) and `neutral`
  (4 plain assembly briefs as a false-positive baseline). `HARNESS.md` is the
  correction-experiment contract: an A/B/C design (A = ungated agent with the skill's normal
  lock/context, C = A's output corrected against verbatim lint findings, optional B control
  isolating what the diagnostics add over the rules prose alone), five outcome labels
  (`within-lock`/`lock-extended`/`gate-dodge`/`non-convergent`/`errored`, with `gate-dodge`
  outranking the others), and an intent-preservation judge whose mechanics are inherited from
  `references/eval-harness.md` (anchored scale, binary vote, position-randomized) — a gate
  pass earned by styling less or dropping the asked-for element is a FAILURE, not a pass.
  Names primary metrics (correction rate, rounds-to-clean at N=3, false-positive rate,
  intent-preservation rate) and cross-references `references/eval-harness.md` (configuration
  ranking) without blurring into it. `gauntlet/LANES.md`'s `evals-files` lane now also checks
  `tasks.json`'s `file` path convention and asserts every ERROR/WARN `expected_severity`
  names a section whose `add()` calls can produce that level (`judge-only`/`n/a`/neutral
  tasks exempt). `skill-scaffold/README.md`'s phase-5 line now names both new files.
- **`scripts/eval-correction.mjs`** (class: minor, new script, no lock impact). The
  correction-experiment runner: implements `skill-scaffold/root/evals/HARNESS.md` as code — does
  a correction round driven by `adherence-lint.mjs`'s findings move a task from off-lock to
  on-lock, without quietly deleting what was asked for. Runs every `tasks.json` task through
  condition A (fresh agent, the sandboxed lock AND `--src-context` tree — MINUS `evals/` and
  `gauntlet/`, the experiment's own answer key, which condition A never sees — no gate) and
  condition C (A's exact output + verbatim lint findings scoped to the task's own output file,
  path-normalized so `out//x.html` and `out/x.html` compare equal, with NO baseline masking on
  that file — a task whose output file already exists before condition A runs is `errored`, never
  scored — up to `--rounds` rounds, early-stop on a clean scored signal). With `--control`,
  condition B (rules prose, no diagnostics, the same hidden-lint stop rule, also screenshotted and
  judged). Scores each task by its `expected_severity` exactly as HARNESS.md specifies (ERROR: an
  ERROR finding on the task's own file; WARN: the named section's finding on that file;
  `judge-only`: a provenance question put to a judge model, an unscored judge makes the task
  itself errored; `n/a`: whether the gate ran at all; `neutral`: condition A only, the same
  file-scoped false-positive rate). Labels each corrected task within-lock / lock-extended /
  gate-dodge / non-convergent / errored — gate-dodge (a judge verdict of intent-lost, or a
  mechanically detected deletion) outranks a lint-clean result; a judge that returns no parseable
  verdict, OR never ran at all because both renders were empty, is flagged (one shared
  `judgeUnscored`/`unjudgeable` accounting) and excluded from the intent-preservation rate rather
  than silently read as a pass. **The correction rate itself is gated on `pressureFired`** — a
  task whose expected pressure never produced a finding in condition A is reported as its own
  excluded count, `Pressure never fired : N/M`, never folded into a flattering rate. The
  intent-preservation judge screenshots condition A's and C's output (Playwright, self-contained
  HTML; a body that renders no visible content — head/title text does not count — is `errored`
  before ever reaching the judge), randomizes which screenshot is labeled BEFORE/AFTER per pass,
  and majority-votes across `--judge-passes` with a critique-written-before-verdict response
  schema (references/eval-harness.md's judge-design rules; some prompt phrasing follows the
  before/after methodology HARNESS.md itself credits to @shadcn/lint, MIT, see NOTICE).
  `--mock <script>` replaces every `claude` CLI call (agent or judge) with a caller-supplied
  script that receives the exact same argv a real call would. Every `task.file` is validated at
  load time (an absolute path, or one that escapes its sandbox after `path.posix.normalize`, is a
  setup error naming the task id) and re-asserted at every point it is resolved against a
  sandbox — the claim that nothing is written outside `os.tmpdir()` and the results dir is now
  enforced, not merely assumed. A real run does one minimal auth/CLI preflight before the task
  loop starts, so an expired session aborts once with the CLI's own message instead of every task
  producing an identical, uninformative `errored` row. Every `spawnSync` carries
  `killSignal: 'SIGKILL'` so a misbehaving child cannot wedge the runner past its configured
  timeout. `<out>/run-<ISO>/results.json` (default `<lockDir>/.eval-correction`) carries cost,
  token and wall-time totals per task and per run; a mock run's `results.json` carries
  `"mode":"mock"` and the printed summary visibly shouts MOCK.

### Fixed

- **Brand leakage in `new-system.mjs`.** The usage comment used a real bank as its example
  system name. Replaced with `acme-banking`, the neutral example used elsewhere in the docs. The
  built-in leakage sweep could not know that term; it surfaced only when `release-check` was run
  with an explicit `--ban`. **Run the sweep with the specific brand names you have worked with
  recently, not just the defaults** — that is what `--ban`/`--ban-file` are for. Note also that a
  sweep is only valid for the tree it ran against: re-run it after the last edit, including edits
  to this file.
- **`release-check` went red on `.omc/` local session state.** A local dev plugin writes
  per-session JSON under `.omc/` at the repo root, and those files carry absolute machine paths,
  so the local-user-path pattern class failed the brand-leakage lane on a tree that ships none of
  it: the directory is gitignored and regenerates every session. `walk()` and `walkSymlinks()`
  now skip `.omc` alongside `node_modules` and `.git`. Same class as the `.git` exclusion: local
  tooling state is not release surface. Proven in both directions, green with `.omc/` present and
  containing machine paths, still red on a machine path planted in a scanned file.

### Changed

- `references/motion-craft.md` — reduced motion now documents the two strategies mature systems
  actually ship (a dedicated reduced variant of the animation vs swapping in a static asset),
  plus the two rules governing both: land on the final state rather than a paused mid-frame, and
  gate the re-trigger paths, not just the initial play. Notes the per-instance-flag-over-global
  pattern as the signal that reduced motion is a product feature rather than a courtesy.
- `references/microcopy-a11y-i18n.md` — the accessible name and the automation identifier are
  two different fields with different lifecycles: one written for a person and translated, one a
  stable machine key never announced. Plus announcing state changes, silencing decorative
  elements, and three named pitfalls.

Both references stay byte-identical across all three trees (engine + two studios); verified by
hash after propagation.

- `references/spec-capture.md`: two corrections from measured work on 2026-09-02. Class:
  patch, correction and clarification, no generated output changes behavior.
  - §Authentic assets gains an exception, under transforms: verbatim asset reuse holds
    only at identity scale on integer device-pixel boundaries. An icon composited under
    `transform: scale(0.9615)` still diffed at 66px after the reference's own pixels were
    substituted in (down from 114px, not to 0), because the compositor resamples a bitmap
    under a non-identity transform. States the two honest options: export the asset at
    final device size and place it at identity, or accept and record the residual.
  - New §Figma REST fallback, for when the MCP is unreachable for lack of a seat: on the
    first `429`, read `Retry-After` and `x-figma-rate-limit-type` before retrying. A
    plan-tier cap returned `retry-after: 331775` (about 3.8 days) while `/v1/me` kept
    returning 200; a 200 there does not mean the file endpoints are open. States the stop
    rule (record the reopen time, stage the scripts, do not blind-retry) and the token
    handling rule (read only inside a header, output only to a file via `-o`, never
    echoed).
- `references/dataviz-craft.md` deepened from the design-KB mining wave: bump chart,
  ridgeline and beeswarm join the selection table; a per-type table of the one lie each
  chart type invites, checked by the self-critique; six new honesty rules (crowding is
  data, round once then draw from the rounded number, drift checked as relative error,
  disclose the missing and never impute it, a connector is a gap and not a trajectory,
  tight domains disclosed with the bar/slopegraph/dumbbell distinction); per-genre anatomy
  specs; theme-safe ramp language ("stronger contrast is larger", never "darker is
  larger": the legend sentence that ships false in one theme); contrast computed on
  composited colors with the border trick for small marks; a data-color-scales section
  (sequential, diverging and categorical scales with the flat-derivative test and
  generate-score-then-lint); and a bind-the-number-to-the-mark verification hook.
- `references/spec-capture.md` gains a live-product reference capture flow for rung 3
  sources: stitched full-page capture over one-shot fullPage, settle on signals rather
  than stopwatches, container-scroller detection, isolated browser profiles with
  bot-check and login-wall detection by name, sharding past ~16,000px, checking the
  output rather than the exit code, contiguous section crops, and actuate-before-capture.
  Adapted from Skills by Meng To (MIT); credited in NOTICE.
- `skill-template.md`: the per-artifact routing block now routes color work beyond pasted
  lock values to `color-science.md`, and generator-configuration comparisons to
  `eval-harness.md`.

## 1.0.0 — 2026-08-14

First stable release. The gate is proven by tests that are themselves tested.

### Added
1. README with the full story: why fidelity beats generation speed, pain points, how this
   differs from generators, linters, token pipelines and screenshot testing, ASD-STE100
   install steps with per-step verification, and an animated demo of the gate catching a
   raw-hex defect (docs/demo.gif).
2. GUIDE.md: a 15 minute guided tour on the golden fixture with one deliberate failure,
   shown red, then fixed and shown green.
3. FAQ.md: twelve questions, including platform support and "the machine outranks the agent".
4. CI (.github/workflows/ci.yml): static gates on Ubuntu and macOS, the pixel self-test on
   macOS as the reference platform, and an experimental non-blocking Windows lane.
5. setup-check now prints the project wordmark banner as its first line.
6. release-check: reviewed-GIF carve-out for docs/*.gif (magic-byte checked, 10 MB cap),
   .yml added to the ship allowlist, .git excluded from tree walks.
7. Surface-craft references for three new artifact classes, adapted from diagram-design by
   Cathryn Lavery (MIT, credited in NOTICE): references/diagram-craft.md (connector rules,
   complexity budgets, semantic node treatments), references/dataviz-craft.md (chart specs,
   series color discipline, data honesty rules, dashboard composition), and
   references/slides-and-decks.md (deck grammar, editorial page anatomy, 2x2 variants,
   dark-slide derivation). skill-template.md now routes generators to them per artifact type.
8. adherence-lint: an `a11y` section covering the mechanical half of an accessibility
   review. Seven ERROR checks, each a defect with one correct fix: heading-order jumps,
   `<img>` with no alt, unlabelled fields, positive tabindex, controls with no accessible
   name, interactive source with no `:focus-visible` rule, and `outline: none` with no
   replacement. One WARN check, advisory by design: transition or animation with no
   `prefers-reduced-motion` guard. That one is a judgment call rather than a defect (how
   much movement is too much depends on how far it moves and how often it fires, which
   source alone cannot decide), so it reports and lets the author decide instead of
   blocking a screen over a 150ms fade. Contrast was already covered by its own section and
   is not duplicated here. What a static scan cannot decide (whether alt text is meaningful,
   whether focus order matches visual order) is deliberately absent: a green a11y section
   means "no mechanical defect found", never "accessible".
   **Breaking for existing consumers**: screens that ship interactive controls with no
   focus style now fail the gate. Motion without a reduced variant only warns.
9. contract-guard: a `fault-injection` section that mutates a temp copy of the golden
   fixture one defect at a time and requires each a11y check to go red, plus a control
   asserting the pristine fixture stays clean. Runs on every invocation, no browser needed.
   A check that cannot fail is not a check, and nothing else in the suite would notice a
   section accidentally reduced to a no-op.
10. fixtures/golden/screen-home.html gained a `:focus-visible` rule. The fixture shipped a
   button with no keyboard focus style, which the new check correctly rejected. Inserted
   after the `.btn` block so `screen-home.html:42` still points at the line GUIDE.md and the
   demo GIF cite, and the rule does not render unfocused, so the golden reference PNG is
   unchanged (proven by the pixel self-test).
11. references/surface-classes.md: the engine generates for phones, desktop apps and websites
   from the same lock and previously had no notion of which, so mobile-shaped defaults reached
   pointer surfaces by omission. It separates two questions that had been conflated: **what the
   user touches the screen with** decides target sizes and whether hover is load-bearing, while
   **how wide the screen is** decides layout, density and navigation pattern. Target floors
   follow the input class and never the width, because every common tablet in landscape (1180 to
   1366px) is wider than most desktop breakpoints while remaining a pure touch device, so a
   width-keyed rule would hand a finger-operated screen a 24px target and the gates would
   certify it. An undeclared class resolves upward to touch, since 44px on a pointer surface is
   merely roomy while 24px on a touch surface is unusable. Adapted from genjutsu (MIT, credited
   in NOTICE); routed from skill-template.md section 1.
12. taste-and-composition: the hit-area rule said `≥44×44px touch, ≥40×40px dense desktop`. The
   desktop figure was a number picked once for mobile-era work: WCAG 2.5.8 sets the pointer
   floor at 24×24 and real dense desktop systems run 24 to 32px icon buttons, so a faithfully
   captured system would have sat permanently in violation of the engine's own rule, which is
   how a guideline gets ignored. Now keyed by surface class and anchored to the WCAG level
   rather than to a chosen number, with the captured system explicitly outranking the default.
13. ia-and-navigation: the hover-only navigation ban was justified only as "unusable on touch".
   On a pointer surface the failure is that it is unreachable by keyboard. Both are now stated.
14. references/motion-craft.md: the engine has carried `tokens.motion.durationsMs` and
   `tokens.motion.easings` in the lock schema since the beginning, and the lint has enforced
   motion rules for as long, with no reference explaining either. This closes that: durations
   and curves are read from the lock by name (a hard-coded 250ms is the same defect class as a
   hard-coded hex), spring-for-spatial and tween-for-effects explains why a system's standard
   curve looks as it does, exits are never staggered, and the reduced variant is designed rather
   than derived. Two rules the pipeline needed and nobody had written: **the pixel gate cannot
   see motion**, so a green diff never implies the animation was reviewed, and **motion must not
   be in flight at capture**, or the diff is nondeterministic and the failure masquerades as a
   flaky threshold. Includes the native-to-web translation layer, since a prototype of a native
   app is HTML while the system it reproduces is specified for Android or Apple.
15. references/modern-css.md: scroll-driven animations, view transitions, `@starting-style`,
   anchor positioning and container queries, with the layered fallback ladder (start visible,
   then enhance) that prevents the blank-page failure where content begins at opacity 0 and the
   animation never runs. Two traps specific to this pipeline: the pinned render browser confirms
   a feature works in that build and nowhere else, so support decisions are never made by
   observing a green diff; and only the container-query branch that applies at the capture
   viewport is ever pixel-verified. Deliberately ships no browser-support table, because a stale
   one gets believed.
16. references/scope-contract.md: size a request before running the pipeline on it, and state
   what the work will do in a form the gates can check afterwards. Four tiers (Touch, Region,
   Screen, Set) select a proportionate gate set, but the compliance floor (content lint plus
   the disclosure inventory) runs at every tier and never scales down. The contract itself is
   INTENT with no adjectives, CHANGES, USES by token name, and FROZEN, which makes it
   falsifiable: after the gates pass, the diff is checked against the contract, so a change
   outside CHANGES is reported as scope creep and anything in FROZEN that moved is a failure
   regardless of what the gates scored. Closes a real hole, since a gate suite answers "is this
   output legal" and nothing previously answered "is this the output that was asked for".
   Adapted from the scope-and-thesis stages of genjutsu's cast (MIT, credited in NOTICE);
   routed from skill-template.md section 1, and its reporting rule folded into section 6.
17. references/variations.md gained a "Showing the set" section: ask once how the reviewer
   wants to see options and keep that mode for the session, show only values that are in the
   lock or the annotation (anything else becomes a second unvalidated spec), treat the
   comparison bundle as throwaway, and show a variation's reduced-motion state beside it.
   Adapted from genjutsu by Adrien Thevon (MIT, credited in NOTICE).
18. references/variations.md: how to produce a set of alternative solutions to the same
   problem inside a locked system. Declared axes instead of undeclared restyling, the
   substantive-change test, restrained-to-bold ordering, and the rule that every variation
   is still a lock screen: lint-clean, full disclosure inventory, own self-critique, and an
   explicit statement of which gates ran (a net-new variation has no reference, so the pixel
   gate does not apply to it). Adapted from claude-design-system-prompt by Trystan-SA (MIT,
   credited in NOTICE); routed from skill-template.md.
19. dataviz-craft.md and slides-and-decks.md strengthened with rules from the
   data-visualization literature (Few, Knaflic, Cairo, Wilke, Schwabish, Zelazny):
   question-driven chart selection with slope, distribution, composition, dumbbell and
   Sankey rows; dual-axis ban; proportional ink; small-multiples contract; color-alone
   ban with CVD guidance; comparison-point and actionability rules for dashboard widgets;
   verifier-vs-decider audience mode; title magnitude discipline; the deck-level ask
   slide; and the out-of-context test in the deck gate.
20. references/ia-and-navigation.md: information architecture and navigation rules for
   multi-screen surfaces, adapted from ia-practitioner by Sidhanth Povil (MIT, credited in
   NOTICE): seeking modes, classification-scheme selection, structural budgets, navigation
   kit and principles, label rules tied to the lock's content vocabulary, and gate hooks.

### Changed
1. adherence-lint no longer walks `dist/` or `*.preview.html`. Both are generated,
   self-contained bundles of screens already linted from their own sources, so scanning them
   reported every finding twice and fed multi-hundred-KB inlined documents to scanners that
   degrade superlinearly. Measured on a real capture: a full-directory run that previously did
   not finish in five minutes now completes in **0.9 seconds**. Backported from a private
   install. Being precise, because the number invites the wrong conclusion: this stops feeding
   the scanners pathological input, it does not fix the superlinear behaviour, and a genuinely
   large source file outside those paths still takes minutes.
2. Golden fixture is English-native: en locale, USD formats, English voice chart, jargon
   list and disclosure inventory; pixel reference recaptured. Fixture line numbers are
   preserved so GUIDE references stay exact.
3. CI runs on Node 22.
4. A Chromium build mismatch is now **exit 2 (setup error) instead of a warning**, matching the
   behaviour the studio forks have shipped since July. A different build rasterizes text,
   antialiasing and compositing differently, which invalidates both the noise-floor calibration
   and every stored reference image, so continuing produced a diff that looked authoritative and
   meant nothing. That is a setup problem for a human to fix, never a fidelity finding. Absent
   `meta.chromiumBuild` is still not checked here, since there is nothing to disagree with.
   CONTRACT.md determinism invariant 1 and references/pixel-diff-tuning.md updated to match.

### Fixed
1. Windows portability in release-check: walked paths are posix-normalized and every
   constant compared against them uses forward slashes, including the scanner's own
   pattern-class carve-out (the script previously self-flagged its regex definitions
   on Windows).

## 0.9.0 — 2026-08-09

First public-preparation release (previously developed privately as "fidelity-engine").

- Core pipeline: `capture-figma` (Figma capture → design-lock.json + derived token artifacts),
  `render` (deterministic screenshots), `geometry`, `diff` (pixel gate with per-tile ceilings and
  masks-with-budgets), `adherence-lint` (tokens, fonts, microcopy, disclosures, content-lock,
  forbidden-substitutes), `verify` (orchestrator with loop control), `new-system` (per-system
  skill scaffolding), `build-component-fixture`.
- Meta-gates: `contract-guard` (mechanical CONTRACT.md enforcement, ajv schema validation of any
  lock via `--lock`, golden-fixture self-test) and `release-check` (brand-leakage sweep with
  pattern classes, default-deny clean tree, fresh-install simulation).
- Lock features: provenance hash-chain over derived artifacts, fonts and reference images;
  `decisions[]` ledger; `netNew` referenceless screens with `lockedStrings` content lock;
  `forbidden` substitute bans; DTCG token emission.
- Docs: CONTRACT.md (the shared contract), RELEASING.md, SECURITY.md, vendored references
  (capture flow, mode routing, pixel-diff tuning, taste, microcopy).

Renamed from the working title `fidelity-engine-runtime` to `fidelity-machine`.
