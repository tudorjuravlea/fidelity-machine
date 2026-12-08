// Planted breaks for fixtures/docs/doc-claims.test.mjs, in a document of the skill scaffold.
//   node scripts/mutation-run.mjs fixtures/docs/scaffold-paths.mutations.mjs
import readme from './readme.mutations.mjs';

export default {
  target: 'skill-scaffold/capture/templates/social/ARCHETYPES.md',
  copy: readme.copy,
  test: readme.test,
  mutations: [
    { name: 'the engine\'s notice named as if the capture had one', find: '`ENGINE/NOTICE`', replace: '`../../NOTICE`' },
    { name: 'a skill file the scaffold does not write', find: '`references/playbook.md`', replace: '`references/playbok.md`' },
    { name: 'the formats file named one folder too shallow', find: '`../../formats.json`', replace: '`../formats.json`' },
  ],
};
