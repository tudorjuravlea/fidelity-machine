// Planted breaks for fixtures/docs/doc-claims.test.mjs, in a reference: a path that leads nowhere.
//   node scripts/mutation-run.mjs fixtures/docs/reference-paths.mutations.mjs
import readme from './readme.mutations.mjs';

export default {
  target: 'references/mode-b.md',
  copy: readme.copy,
  test: readme.test,
  mutations: [
    { name: 'a sibling reference by a name that is not its file', find: '`./pixel-diff-tuning.md`', replace: '`./pixel-diff-tunning.md`' },
    { name: 'a sibling reference in letters of another case', find: '`./pixel-diff-tuning.md`', replace: '`./Pixel-Diff-Tuning.md`' },
    { name: 'the contract looked for beside the references', find: '`../CONTRACT.md`', replace: '`./CONTRACT.md`', count: 3 },
    { name: 'the derived tokens named from where the references used to live', find: '`assets/tokens.css`', replace: '`../assets/tokens.css`' },
    { name: 'an engine script that is not there', find: '`./microcopy-voice.md`', replace: '`scripts/microcopy-lint.mjs`' },
  ],
};
