// Planted breaks for fixtures/docs/workflow-pins.test.mjs, in its own reader: a line it cannot
// read must be refused by name, not passed over and not judged as something else.
//   node scripts/mutation-run.mjs fixtures/docs/workflow-pins-reader.mutations.mjs
import workflow from './workflow-pins.mutations.mjs';

export default {
  target: 'fixtures/docs/workflow-pins.test.mjs',
  copy: workflow.copy,
  test: workflow.test,
  mutations: [
    { name: 'the reader sees the key only where a step starts', find: 'const CARRIES_THE_KEY = /(?:^|[\\s{,])["\']?uses["\']?\\s*:/;', replace: 'const CARRIES_THE_KEY = /^\\s*(?:-\\s+)?uses:/;' },
    { name: 'a key with nothing after it is read as an action', find: 'uses:\\s+(\\S+)(.*)$/;', replace: 'uses:\\s*(\\S*)(.*)$/;' },
    { name: 'a line in another shape is passed over', find: 'if (!uses) wrong.push(', replace: 'if (!uses) String(' },
  ],
};
