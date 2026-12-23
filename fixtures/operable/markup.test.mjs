// operability-core on three faults the markup carries (CONTRACT.md §Invocation contract,
// operability-audit.mjs): something marked `hidden` that is on the page, a control inside a
// control, a message area inside a control. Read from the rendered page, nothing is pressed.
//   node --test "fixtures/operable/*.test.mjs"
// Needs the pinned Chromium (npx playwright install chromium), like render.mjs itself.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { auditPage, probeClickListeners } from '../../scripts/operability-core.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const b = { browser: null, context: null };

before(async () => {
  b.browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  b.context = await b.browser.newContext({ viewport: { width: 720, height: 640 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await b.context.addInitScript(probeClickListeners);
});
after(async () => { await b.browser?.close(); });

async function audit(file) {
  const page = await b.context.newPage();
  try {
    await page.goto(pathToFileURL(path.join(HERE, file)).href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    return await auditPage(page, { patterns: false, contrast: false, motion: false, targets: false });
  } finally {
    await page.close();
  }
}
const of = (r, rule) => r.findings.filter((f) => f.rule === rule).map((f) => `${f.level} ${f.element.match(/#[\w-]+/)?.[0]}`).sort();
const lines = (r) => JSON.stringify(r.findings.map((f) => `${f.level} ${f.message}`));

test('hidden-shown: an element with the hidden attribute that an author style displays is named once, at the outermost', async () => {
  const r = await audit('markup.bad.html');
  assert.deepEqual(of(r, 'hidden-shown'), ['ERROR #shown'], lines(r));
});

test('nested-control: a control inside a button is an ERROR, inside a link or a summary a WARN, named at the inner one', async () => {
  const r = await audit('markup.bad.html');
  assert.deepEqual(of(r, 'nested-control'), ['ERROR #chip-x', 'WARN #more', 'WARN #save'], lines(r));
  const chip = r.findings.find((f) => f.rule === 'nested-control' && f.level === 'ERROR');
  assert.match(chip.evidence.outer, /#chip\b/);
});

test('live-in-control: a message area inside a button is named', async () => {
  const r = await audit('markup.bad.html');
  assert.deepEqual(of(r, 'live-in-control'), ['WARN #said'], lines(r));
});

test('the same things done right are quiet', async () => {
  const r = await audit('markup.good.html');
  assert.equal(lines(r), '[]');
});
