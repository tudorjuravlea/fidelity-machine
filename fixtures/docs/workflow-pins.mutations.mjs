// Planted breaks for fixtures/docs/workflow-pins.test.mjs, in the workflow.
//   node scripts/mutation-run.mjs fixtures/docs/workflow-pins.mutations.mjs
const CHECKOUT = 'actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0';
const SETUP_NODE = '@49933ea5288caeca8642d1e84afbd3f7d6820020';

// One step of the last job, to write it another way.
const LAST = `continue-on-error: true\n    steps:\n      - uses: ${CHECKOUT}`;
const lastAs = (step) => `continue-on-error: true\n    steps:\n      - ${step}`;

export default {
  target: '.github/workflows/ci.yml',
  copy: ['.github', 'fixtures/docs'],
  test: ['node', '--test', 'fixtures/docs/workflow-pins.test.mjs'],
  mutations: [
    { name: 'an action named by a tag', find: CHECKOUT, replace: 'actions/checkout@v4', count: 3 },
    { name: 'an action named by a tag, the version still beside it', find: CHECKOUT, replace: 'actions/checkout@v4 # v4.4.0', count: 3 },
    { name: 'an action named by a branch', find: SETUP_NODE, replace: '@main', count: 3 },
    { name: 'an action named by a short commit', find: SETUP_NODE, replace: '@49933ea', count: 3 },
    { name: 'a commit one character short', find: SETUP_NODE, replace: '@49933ea5288caeca8642d1e84afbd3f7d682002', count: 3 },
    { name: 'a commit with no version beside it', find: ' # v4.4.0', replace: '', count: 6 },
    { name: 'a commit with only the moving tag beside it', find: ' # v4.4.0', replace: ' # v4', count: 6 },
    { name: 'a step in braces, by tag', find: LAST, replace: lastAs('{ uses: actions/checkout@v4 }') },
    { name: 'the key in quotes, by tag', find: LAST, replace: lastAs('"uses": actions/checkout@v4') },
    { name: 'a space before the colon, by tag', find: LAST, replace: lastAs('uses : actions/checkout@v4') },
    { name: 'the action on the line below its key, by tag', find: LAST, replace: lastAs('uses:\n          actions/checkout@v4') },
    { name: 'no action left to read', find: '- uses: actions/', replace: '- run: echo actions/', count: 6 },
  ],
};
