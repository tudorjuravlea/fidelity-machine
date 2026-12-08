// Every action a workflow runs, held to one commit.
//   node --test "fixtures/docs/*.test.mjs"
// A tag on someone else's repository can be moved to other code overnight; a commit cannot. So each
// `uses:` line names its action by the full 40-character commit, and the version that commit
// carried when it was pinned sits in a comment after it, for the reader and for the next update.
//
// This reads lines, not YAML, so it takes one shape and refuses every other by name: the key and
// its action on one line, `uses: owner/repo@<commit> # v1.2.3`, after the step's dash or on a line
// of its own. A line that carries the key any other way (in braces, in quotes, with a space before
// the colon, the action on the line below, commented out, or the word and a colon in a comment or
// a string) fails, and the message says it is the shape.
//
// What this cannot see: whether the commit IS the version the comment names. That is a question
// for the action's own repository, and no test here uses the network.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKFLOWS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.github', 'workflows');
const CARRIES_THE_KEY = /(?:^|[\s{,])["']?uses["']?\s*:/;
const THE_SHAPE = /^\s*(?:-\s+)?uses:\s+(\S+)(.*)$/;
const BY_COMMIT = /^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/;
const VERSION_BESIDE_IT = /^\s+# v\d+\.\d+\.\d+$/;

// What is wrong with a workflow's text, one line each, and how many lines carried the key.
function read(file, source) {
  const wrong = [];
  let seen = 0;
  source.split('\n').forEach((text, i) => {
    if (!CARRIES_THE_KEY.test(text)) return;
    seen += 1;
    const uses = text.match(THE_SHAPE);
    if (!uses) wrong.push(`${file}:${i + 1} carries \`uses:\` in a shape this test does not read: write the step as \`uses: owner/repo@<commit> # v1.2.3\` on one line, and keep the word with its colon out of comments and strings`);
    else if (!BY_COMMIT.test(uses[1])) wrong.push(`${file}:${i + 1} ${uses[1]} is not pinned by a 40-character commit`);
    else if (!VERSION_BESIDE_IT.test(uses[2])) wrong.push(`${file}:${i + 1} ${uses[1]} does not say which version that commit is (a trailing "# v1.2.3")`);
  });
  return { wrong, seen };
}

test('every action a workflow uses is pinned by its full commit, with the version beside it', () => {
  const wrong = [];
  let seen = 0;
  for (const file of readdirSync(WORKFLOWS).filter((n) => /\.ya?ml$/.test(n)).sort()) {
    const found = read(file, readFileSync(path.join(WORKFLOWS, file), 'utf8'));
    wrong.push(...found.wrong);
    seen += found.seen;
  }
  assert.deepEqual(wrong, []);
  assert.ok(seen > 0, 'no `uses:` line was found: the reader has gone blind');
});

test('the reader takes the one shape it reads, and refuses every other by name', () => {
  const pinned = `actions/checkout@${'0123456789abcdef'.repeat(2)}01234567`;
  for (const taken of [`      - uses: ${pinned} # v4.4.0`, `        uses: ${pinned} # v4.4.0`]) assert.deepEqual(read('w.yml', taken), { wrong: [], seen: 1 }, taken);
  const refused = {
    'the action on the line below': `      - uses:\n          ${pinned} # v4.4.0`,
    'a step in braces': `      - { uses: ${pinned} } # v4.4.0`,
    'the key in quotes': `      - "uses": ${pinned} # v4.4.0`,
    'a space before the colon': `      - uses : ${pinned} # v4.4.0`,
    'a step that is commented out': `      # - uses: ${pinned} # v4.4.0`,
    'the word and a colon in a comment': '# Each job uses: the pinned checkout.',
    'the word and a colon in a string': '      - run: echo "uses: nothing"',
  };
  for (const [what, text] of Object.entries(refused)) {
    const found = read('w.yml', text);
    assert.equal(found.wrong.length, 1, `${what}: ${JSON.stringify(found)}`);
    assert.match(found.wrong[0], /^w\.yml:1 carries `uses:` in a shape this test does not read/, what);
  }
  assert.match(read('w.yml', '      - uses: actions/checkout@v4 # v4.4.0').wrong[0], /actions\/checkout@v4 is not pinned/);
  assert.match(read('w.yml', `      - uses: ${pinned}`).wrong[0], /does not say which version/);
  assert.deepEqual(read('w.yml', '      - run: npm test\n        name: what the job uses'), { wrong: [], seen: 0 });
});
