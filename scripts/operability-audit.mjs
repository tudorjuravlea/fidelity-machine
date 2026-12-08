#!/usr/bin/env node
// operability-audit.mjs — rendered operability audit: can every control on a screen be found by
// name, reached from the keyboard and seen when it has focus. It needs no ground truth and reads
// nothing from the lock but where the screen is and how big, so it holds for any design system.
//
// adherence-lint's `a11y` section reads the source; this renders the screen in the pinned Chromium
// and reads what the browser built. Then it drives the keys: every tab list, radio group, toolbar,
// tree, listbox, combobox, slider, switch, checkbox, menubar, open menu and open dialog on the page
// is handed to the borrowed pattern checker (UI SDK's testing kit, vendored in runtime/ui-sdk/),
// which presses the pattern's keys and reports where focus and state did not follow. The rules,
// their levels and their limits are documented in scripts/operability-core.mjs.
//
// verify.mjs runs it as a gate for every screen the lock declares `"operable": true`. Run on its
// own it audits whatever screen it is given: a poster or a slide has no controls and comes back
// INCONCLUSIVE, which is the answer.
//
// Usage: node operability-audit.mjs --lock <path/to/design-lock.json> [--screen <id>] [--strict]
//                                   [--no-patterns] [--max-stops <n>] [--ready-timeout <ms>]
//                                   [--accept-no-sandbox]
//   --screen omitted → every screen in the lock.
//   --strict         → WARN findings fail the audit too (default: only ERROR fails).
//   --no-patterns    → leave the driving passes out (the keys the borrowed checker presses, the
//                      clicks on two-state toggles, the dialogs opened), for a screen that is still markup (a
//                      picture of a switch): only the rules that read the page as it stands run.
//   --max-stops      → how many Tab stops to walk and photograph (default 80).
//   --ready-timeout  → how long to wait for [data-render-ready] (default 15000 ms, as render.mjs).
//   --accept-no-sandbox → a screen that is neither a local file nor on a loopback address is
//                      opened with the browser's sandbox on, and the run is exit 5 if the sandbox
//                      does not start; this opens it without one, and the report's `launch` says so
//                      (scripts/launch-core.mjs).
//   Renders at the screen's captureWidth × captureHeight and colorScheme, always at dpr 1.
//   Writes .report/<screen>.operable.json (next to the lock).
// Exit codes (CONTRACT.md): 0 pass · 1 operability finding (an ERROR, or a WARN under --strict)
//   · 2 setup/usage error (bad args, unparseable lock, screen missing a field)
//   · 5 render failure (Chromium did not launch, the page did not load or never became ready)
//   · 6 INCONCLUSIVE — nothing to operate on the page, or the Tab walk was cut at its limit. Not a
//     pass, not a finding. A real finding beats this code; 2 and 5 beat both.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { DEFAULT_MAX_STOPS, auditPage, probeClickListeners } from './operability-core.mjs';
import { ACCEPT_NO_SANDBOX, launchBrowser, targetKind, watchLanding, within } from './launch-core.mjs';

// Loaded at run time so that a machine without the package gets a setup error (exit 2) and the
// way to fix it, not an uncaught module error: Node exits 1 on those, and 1 means a fidelity
// finding here (CONTRACT.md §Exit codes).
let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch (err) {
  console.error(`operability-audit.mjs: exit 2 (setup/usage error): the browser package is not installed (${err?.code ?? err?.message ?? err}). Run scripts/setup-check.mjs for the install command.`);
  process.exit(2);
}

const USAGE = `usage: node operability-audit.mjs --lock <path/to/design-lock.json> [--screen <id>] [--strict] [--no-patterns] [--max-stops <n>] [--ready-timeout <ms>] [${ACCEPT_NO_SANDBOX}]
exit codes: 0 pass · 1 operability finding · 2 setup/usage error · 5 render failure · 6 inconclusive (nothing judged)`;

// The build render.mjs pins (channel "chromium" = Playwright's full Chromium, not the headless shell).
const CHROMIUM_CHANNEL = 'chromium';

function die(code, msg) {
  console.error(`operability-audit.mjs: ${msg}`);
  if (code === 2) console.error(USAGE);
  process.exit(code);
}

function parseArgs(argv) {
  const args = { lock: null, screen: null, strict: false, patterns: true, maxStops: DEFAULT_MAX_STOPS, readyTimeout: 15000, acceptNoSandbox: false, help: false };
  const count = (flag, raw) => {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1) die(2, `${flag} needs a whole number of 1 or more, got "${raw}"`);
    return n;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--lock') args.lock = argv[++i];
    else if (a === '--screen') args.screen = argv[++i];
    else if (a === '--strict') args.strict = true;
    else if (a === '--no-patterns') args.patterns = false;
    else if (a === '--max-stops') args.maxStops = count(a, argv[++i]);
    else if (a === '--ready-timeout') args.readyTimeout = count(a, argv[++i]);
    else if (a === ACCEPT_NO_SANDBOX) args.acceptNoSandbox = true;
    else die(2, `unknown argument "${a}"`);
  }
  return args;
}

// CONTRACT §Path resolution, as render.mjs applies it: a url that is not http(s):// or file:// is
// a path relative to the lock's directory, and its ?query / #hash still reaches the page.
function resolveScreenUrl(rawUrl, lockDir) {
  if (/^(https?|file):\/\//i.test(rawUrl)) return rawUrl;
  const cut = rawUrl.search(/[?#]/);
  const pathPart = cut === -1 ? rawUrl : rawUrl.slice(0, cut);
  return pathToFileURL(path.resolve(lockDir, pathPart)).href + (cut === -1 ? '' : rawUrl.slice(cut));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log(USAGE); process.exit(0); }
  if (!args.lock) die(2, '--lock <path> is required');

  const lockPath = path.resolve(args.lock);
  let lock;
  try {
    lock = JSON.parse(await readFile(lockPath, 'utf8'));
  } catch (err) {
    die(2, `cannot read/parse lock ${lockPath}: ${err.message} (exit 2 = setup error)`);
  }
  const lockDir = path.dirname(lockPath);
  const screens = Array.isArray(lock.screens) ? lock.screens : [];
  if (screens.length === 0) die(2, `lock ${lockPath} has no screens[] (exit 2 = setup error)`);

  let targets = screens;
  if (args.screen) {
    targets = screens.filter((s) => s.id === args.screen);
    if (targets.length === 0) {
      die(2, `screen "${args.screen}" not in lock (available: ${screens.map((s) => s.id).join(', ')}) (exit 2 = usage error)`);
    }
  }
  for (const screen of targets) {
    const missing = ['url', 'captureWidth', 'captureHeight', 'colorScheme'].filter((k) => screen[k] === undefined || screen[k] === null || screen[k] === '');
    if (missing.length) die(2, `screen "${screen.id}" is missing required field(s): ${missing.join(', ')} (see design-lock.schema.json) (exit 2 = setup error)`);
  }

  const reportDir = path.join(lockDir, '.report');
  await mkdir(reportDir, { recursive: true });

  // One browser for each kind of screen (a file, a loopback address, any other), each started when
  // its first screen comes up: a file keeps the file access it always had, a loopback page is
  // opened without it, a page from anywhere else sandboxed and without it (scripts/launch-core.mjs).
  const started = new Map();
  // Bounded: a script that has its verdict does not wait on a browser that will not close.
  const closeAll = () => within(5000, Promise.all([...started.values()].map((s) => s.browser.close().catch(() => {}))));
  async function browserFor(url) {
    const kind = targetKind(url);
    if (!started.has(kind)) {
      try {
        started.set(kind, await launchBrowser(chromium, { target: url, channel: CHROMIUM_CHANNEL, fileAccess: true, acceptNoSandbox: args.acceptNoSandbox }));
      } catch (err) {
        await closeAll();
        die(5, `exit 5 (render failure/environment): could not launch pinned Chromium (channel "${CHROMIUM_CHANNEL}"): ${err.message}. Run scripts/setup-check.mjs.`);
      }
      const { accepted } = started.get(kind).policy;
      if (accepted) console.error(`operable note: sandbox off for every screen that is not local, accepted by ${accepted}`);
    }
    return started.get(kind);
  }

  let hadRenderFailure = false, hadFailure = false, hadInconclusive = false;

  try {
    for (const screen of targets) {
      const tag = `operable ${screen.id}:`;
      const url = resolveScreenUrl(screen.url, lockDir);
      const { browser, policy: launchPolicy } = await browserFor(url);
      let context, page;
      try {
        context = await browser.newContext({
          viewport: { width: screen.captureWidth, height: screen.captureHeight },
          deviceScaleFactor: 1,
          colorScheme: screen.colorScheme,
          reducedMotion: 'reduce',
        });
        await context.addInitScript(probeClickListeners);
        page = await context.newPage();
      } catch (err) {
        await context?.close().catch(() => {});
        console.error(`${tag} exit 5 (render failure/environment): the browser started and then could not open a page: ${String(err.message).split('\n')[0]}.`);
        hadRenderFailure = true;
        continue;
      }
      // Where the main frame goes is watched from here on, and so is any window the page opens: one
      // that leaves the class of address this browser was started for (a redirect, a script) ends the
      // whole run, exit 5, in the step it is seen; screens after it are not audited. The browser is
      // NOT closed first: closing one whose page is in the middle of going somewhere may never
      // finish, and the process's end takes every browser along.
      const landing = watchLanding(page, launchPolicy, { onLeft: (why) => {
        console.error(`${tag} exit 5 (render failure/environment): ${why}.`);
        process.exit(5);
      } });

      let result, landed;
      try {
        try {
          await page.goto(url, { waitUntil: 'load' });
        } catch (err) {
          landing.left();
          console.error(`${tag} exit 5 (render failure): failed to load ${url}: ${err.message}`);
          hadRenderFailure = true;
          continue;
        }
        try {
          await page.waitForSelector('[data-render-ready]', { state: 'attached', timeout: args.readyTimeout });
        } catch {
          landing.left();
          console.error(
            `${tag} exit 5 (render timeout): [data-render-ready] did not appear within ${args.readyTimeout}ms at ${url}.\n` +
              'Contract: the page MUST set the data-render-ready attribute once fonts, data and layout are settled (the same contract render.mjs holds it to).'
          );
          hadRenderFailure = true;
          continue;
        }
        try {
          await page.evaluate(() => document.fonts.ready);
          await page.mouse.move(screen.captureWidth - 1, screen.captureHeight - 1);
          result = await auditPage(page, { root: lockDir, maxStops: args.maxStops, patterns: args.patterns });
        } catch (err) {
          landing.left();
          console.error(`${tag} exit 5 (render failure): the audit could not read the page: ${err.message}`);
          hadRenderFailure = true;
          continue;
        }
        // The last look, and where the page is, read in one step. The audit defers what it cannot
        // read rather than failing, and a page that left is not a deferral. No planted break holds
        // this line: a page that left is closed, so the read before it has already failed.
        landing.left();
        landed = landing.landed();
      } finally {
        await within(5000, context.close());
        landing.done();
      }

      const errors = result.findings.filter((f) => f.level === 'ERROR');
      const warns = result.findings.filter((f) => f.level !== 'ERROR');
      const judged = result.checked.controls + result.checked.references;
      const failing = errors.length > 0 || (args.strict && warns.length > 0);
      const inconclusive = !failing && (result.deferred.length > 0 || judged === 0);
      const status = failing ? 'fail' : inconclusive ? 'inconclusive' : 'pass';
      if (failing) hadFailure = true;
      if (inconclusive) hadInconclusive = true;

      // A pass that judged no link must not read like a pass that judged them all.
      const quiet = result.checked.linksNotJudged;
      const notJudged = quiet.listener + quiet.router + quiet.file;
      const linkClause = notJudged === 0 ? '' : `; links not judged: ${notJudged} of ${result.checked.links} (${[
        quiet.listener && `${quiet.listener} under a click listener`, quiet.router && `${quiet.router} read as addresses for a router`, quiet.file && `${quiet.file} to a file that was not read`,
      ].filter(Boolean).join(', ')})`;
      const reasons = [...result.deferred];
      if (judged === 0) reasons.push('nothing to operate: the page has no control and no id reference to judge');

      const report = {
        screen: screen.id,
        mode: screen.mode ?? null,
        gate: 'operable',
        strict: args.strict,
        patterns: args.patterns,
        launch: { ...launchPolicy, landed },
        status,
        summary: { errors: errors.length, warns: warns.length, deferred: result.deferred.length, checked: judged, linksNotJudged: notJudged },
        checked: result.checked,
        findings: result.findings,
        deferred: result.deferred,
        manual: result.manual,
        inconclusiveReasons: reasons,
      };
      const reportPath = path.join(reportDir, `${screen.id}.operable.json`);
      await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');

      const head = status === 'pass' ? 'PASS' : status === 'fail' ? 'FAIL' : 'INCONCLUSIVE';
      console.log(`${tag} ${head} — ${errors.length} error(s), ${warns.length} warning(s), ${result.checked.controls} control(s), ${result.checked.references} reference(s), ${result.checked.tabStops} tab stop(s), ${result.checked.focusJudged} focus indicator(s) photographed, ${result.checked.texts} text(s) judged for contrast, ${result.checked.targets} target(s) measured, ${args.patterns ? `${result.checked.patterns} widget(s) driven, ${result.checked.clicks} toggle(s) clicked, ${result.checked.dialogs} dialog(s) opened` : 'no widget driven, no toggle clicked, no dialog opened (--no-patterns)'}${linkClause}`);
      for (const f of errors) console.log(`${tag}   ERROR ${f.message}`);
      for (const f of warns) console.log(`${tag}   WARN  ${f.message}`);
      for (const r of reasons) console.log(`${tag}   inconclusive: ${r}`);
      for (const m of result.manual) console.log(`${tag}   manual: ${m}`);
      console.log(`${tag} report: ${reportPath}`);
    }
  } finally {
    await closeAll();
  }

  process.exit(hadRenderFailure ? 5 : hadFailure ? 1 : hadInconclusive ? 6 : 0);
}

main().catch((err) => die(2, `unexpected error: ${err?.stack || err} (exit 2 = setup error)`));
