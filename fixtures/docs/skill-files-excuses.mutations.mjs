// Planted breaks for fixtures/docs/skill-files.test.mjs, in its own lists of excuses: an excuse that
// has gone stale must fail the suite, or the lists only ever grow.
//   node scripts/mutation-run.mjs fixtures/docs/skill-files-excuses.mutations.mjs
import { COPY, TEST } from './skill-files.mutations.mjs';

const NOT_NAMED = 'const NOT_NAMED = new Map([]);';
const AFTER_CAPTURE = 'const AFTER_CAPTURE = new Map([\n';

export default {
  target: 'fixtures/docs/skill-files.test.mjs',
  copy: COPY,
  test: TEST,
  mutations: [
    { name: 'an excuse is kept for a reference the index now names', find: NOT_NAMED, replace: "const NOT_NAMED = new Map([['ENGINE/references/delegation.md', 'for the orchestrating model only, which is told about it by hand']]);" },
    { name: 'an excuse is kept for a reference that was renamed', find: NOT_NAMED, replace: "const NOT_NAMED = new Map([['ENGINE/references/delegating.md', 'for the orchestrating model only, which is told about it by hand']]);" },
    { name: 'an excuse is kept for a file the scaffold now writes', find: AFTER_CAPTURE, replace: `${AFTER_CAPTURE}  ['DECISIONS.md', 'written when the first decision lands'],\n` },
    { name: 'the walk stops at the entry file: a reference named only by another reference is lost', find: "      toRead.push(readFileSync(node.file, 'utf8'));\n", replace: '' },
  ],
};
