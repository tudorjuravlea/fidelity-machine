# Security

Where the engine writes, which commands reach the network, and what remains on disk afterwards,
with the file behind each statement named, so a reader can verify every line before installing.

## Supported versions and reporting

- **Supported versions:** the latest release only; older releases receive no fixes.
- **Reporting:** report vulnerabilities privately through GitHub private vulnerability
  reporting on this repository, or by email to tudor@juravlea.ro, never in a public issue or
  pull request.
- **No secrets in issues:** never include tokens, credentials, client design-system material,
  or lock files from real systems in issues, pull requests, or reports. Reproduce with the
  synthetic `acme-banking` fixture instead.

## No telemetry, and the only places the network is touched

Nothing in the engine sends data anywhere: no analytics, no usage ping, no crash reporting.
The network is reached only here, each on an explicit command:

- `scripts/ui-sdk.mjs outdated` and `update` query and download the vendored behaviour runtime
  through `npm` (`scripts/ui-sdk.mjs`); `--latest` and `--from <dir>` answer without it.
- `scripts/release-check.mjs` runs `npm install --omit=dev` in a temporary copy for its
  fresh-install check; `--skip-fresh` leaves it out.
- `npm install` and `npx playwright install chromium` are run by the person installing, never
  by a script.
- `scripts/render.mjs` opens the screen in the pinned Chromium from a `file://` URL. The page's
  own requests (fonts, images, scripts it names) go where the page says; every request that
  leaves the lock's tree is recorded in the geometry report, and with lock `render.network:
  "offline"` any host not in `render.allowHosts` is refused and the run exits 5 (CONTRACT.md
  §Determinism invariant 8). `scripts/motion.mjs check` applies the same policy to a piece.
- A screen's `url` may also be `http(s)://`, and then `render.mjs` and `operability-audit.mjs`
  open a page the lock's author does not control. How the browser is started depends on where
  the page is (CONTRACT.md §Browser launch). A local file is opened as before: Chromium's
  sandbox off and file access on, so such a page can read any file you can. A page on a loopback
  address is opened with the sandbox off and without file access. Open only local pages you
  would run as a program. Any other page is opened with the sandbox on
  and without file access, and if the sandbox does not start on your machine the script stops
  with exit 5 instead of going on without it. `--accept-no-sandbox` lets that one run go on
  unsandboxed; the terminal and the report then say so. Pass it only for a page you trust as
  much as a local one. If a page's main frame leaves its class (a loopback server that redirects
  to another host, a script that sends the page there), or the page opens a window on an address
  of the other class, that page or window is closed and the run ends at once with exit 5,
  naming the host; the request for that address has been made by then. The watch ends when the
  script has read the page for the last time and written its files (CONTRACT.md says exactly
  when). What is not held: a
  frame, a script or any other request inside a local page may come from any host and runs with
  the sandbox off. `render.mjs` records those requests, or refuses them in offline mode;
  `operability-audit.mjs` does neither.
- `scripts/capture-url.mjs` opens the one address you name with `--url`, by the same launch
  rule (a page that is not local gets the sandbox, or `--accept-no-sandbox`, or is not opened),
  in a fresh profile: no cookie, no stored data, no service worker, no download, no permission.
  The page's main frame is held to the host of that address: a redirect or a script that names
  another host ends the run with exit 5 before the request is sent, and nothing is written.
  The one exception: a window the page opens on another host is seen as it asks, so that one
  request is made before the run ends. The page's scripts run, in the sandbox; what the script
  asks of the page it asks where those scripts cannot answer for the browser, and what the page
  or the browser says reaches your terminal as one line with no control characters. A page
  cannot hold the run past `--timeout` and five seconds.
  What the page itself takes from other hosts (stylesheets, scripts, pictures, frames) is
  loaded, as in any browser, and each host is listed in the bundle. The address is written to
  the bundle as origin and path only; the script never writes a query, and an address holding a
  password is refused and not printed back. A page that copies its own address into a
  stylesheet value puts it in the bundle itself, so do not name an address whose query is a
  secret. Name only an address you would open in your own browser signed out.
- `scripts/motion.mjs serve` opens a loopback-only server for live presentation; the stage's
  take recorder posts to that server and nowhere else (`runtime/motion/stage.js`). It hands out
  only the file types in its own table (pages, styles, scripts, JSON, text, PDF, pictures, fonts,
  video, sound, captions) and only from the lock's folder and the kit's: a `.env` beside the
  lock, or a picture's name linking to one, is answered like a file that is not there, 404
  (CONTRACT.md §Files read by path), and so is anything whose name, or a folder on the way to
  it, starts with a dot. A file of a listed type with a plain name is
  still handed out, so keep a JSON or text file that holds a secret out of that folder. The
  server a packed deck carries follows the same rule.
- The Figma MCP is reached by the model, not by any script; `references/spec-capture.md`
  says how a personal access token is handled on the REST fallback (never echoed, never logged).

## What the engine writes, and where

- `scripts/new-system.mjs` writes a skill under `~/.claude/skills/<name>/`, or under
  `<dir>/<name>/` when it is given `--out <dir>` (the instantiated SKILL.md, the scaffold's
  durable docs, evals, gauntlet, tools and a `captures/<capture>/` tree) and nothing outside
  it. When a write fails it removes what that run made. It does not run a script afterwards,
  write a hook, or edit any settings file.
- `scripts/capture-figma.mjs` writes the lock it is pointed at and the derived token files in
  `assets/` beside it, and refuses to overwrite an existing lock without `--merge`.
- `scripts/capture-code.mjs` writes one file, the bundle at `--out`, and refuses an `--out`
  that lies inside `--root` or is a link. It reads the tree under `--root` as text: it imports
  only the file system and path modules, so it has no way to run a config it finds, it follows
  no symlink under the root, and a test scans its source for the spellings that load or run
  code, reach the network or read the environment. That scan is a list of spellings, not a
  proof.
- `scripts/capture-url.mjs` writes one file, the bundle at `--out`, and removes a file already
  there before it opens the page. The bundle is written once, to a name nothing is at: a link
  or a file put there during the run is left as it is and the run ends with exit 2. A link on
  the way to the folder is followed. The stylesheets it read are held in
  a folder of the system's temporary directory for the length of the run and removed after.
- `scripts/capture-figma.mjs` refuses a lock, with exit 2 and before it writes a file or makes
  a folder, when the lock holds a token value or slot name that could end its declaration in
  `tokens.css` or open markup (other scripts inline that file into a page), a token family or
  value of the wrong shape, a name, capture date or lock path that could end the comment at
  the top of `tokens.css` and `tailwind.tokens.cjs` (in the second, text after the comment
  would run as JavaScript when the file is required), or a `fonts` entry that could break out
  of the `@font-face` rule `build-component-fixture.mjs` writes from it. The check runs when a
  lock is captured or derived again: a lock edited by hand and not derived again is read by
  `build-component-fixture.mjs` as it stands.
- `render.mjs`, `geometry.mjs`, `layout-audit.mjs`, `operability-audit.mjs`, `diff.mjs`,
  `colour-census.mjs`, `probe-blind-spots.mjs` and `verify.mjs` write under `.render/` and
  `.report/` next to the lock (CONTRACT.md §Invocation contract); `motion.mjs` writes under
  `.motion/<id>/`; `ui-sdk.mjs link` and `motion.mjs new` create one symlink each inside the
  lock's tree. `probe-blind-spots.mjs` and `contract-guard.mjs --self-test` work in a temporary
  directory and write back only their report.
- The engine installs no hooks and registers nothing with an agent harness. The per-system
  skill is a directory of files the person creates with `new-system.mjs`.

## What stays on disk and can quote your material

`.render/` holds screenshots of your screens, `.report/` holds diff images, triplet crops, the
per-screen reports and `verify-report.json`, and `.report/<id>.history.json` keeps every
recorded run. A lint finding can quote the value it flagged (a hex, a string from the lock),
sanitized so a lock cannot author a report line. Keep these directories out of version control
for a real system, and keep live keys out of the pages you render, since the browser fetches
what the page names. Brand fonts, captures and locks live in the per-system skill, never in
this repository; `release-check.mjs` sweeps the engine for brand traces before a release.

(The disclosure shape, what is read, what leaves the machine and what stays on disk, follows
SECURITY.md of ux-ui-agent-skills by Thientan Soparat, MIT; see NOTICE.)
