// Planted breaks for fixtures/docs/doc-claims.test.mjs, in its own tables for the paths a
// document may name that are not in this tree: an excuse nobody uses must fail, and so must a
// link that is no longer followed.
//   node scripts/mutation-run.mjs fixtures/docs/doc-claims-excuses.mutations.mjs
import readme from './readme.mutations.mjs';

export default {
  target: 'fixtures/docs/doc-claims.test.mjs',
  copy: readme.copy,
  test: readme.test,
  mutations: [
    { name: 'an excuse is kept for a path no document names any more', find: 'const NOT_IN_THE_TREE = new Map([\n', replace: "const NOT_IN_THE_TREE = new Map([\n  ['scripts/analyse-activity.mjs', 'a file of the project a credits table names as its source, not of this tree'],\n" },
    { name: 'the kit a motion piece links is no longer read as the runtime it is a link to', find: "const FROM_A_PIECE = [['../../kit', 'runtime/motion']];", replace: 'const FROM_A_PIECE = [];' },
  ],
};
