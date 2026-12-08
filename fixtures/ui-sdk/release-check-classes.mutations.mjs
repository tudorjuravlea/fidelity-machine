// Planted breaks for the two host classes of scripts/release-check.mjs: the loopback names, which
// a few files may spell, and a host somebody owns, which no file may.
//   node scripts/mutation-run.mjs fixtures/ui-sdk/release-check-classes.mutations.mjs
// The suite named below must fail for every one. A break that no longer applies fails the run.
// Spelled in two halves so this file does not carry the name the class looks for.
const loop = `{ label: 'loopback', re: /${'local'}${'host'}|127\\.0\\.0\\.1/i,`;
export default {
  target: 'scripts/release-check.mjs',
  copy: ['scripts', 'fixtures/ui-sdk', 'fixtures/harness', 'runtime/ui-sdk', 'package.json'],
  test: ['node', '--test', '--test-name-pattern=still a hit|was edited', 'fixtures/ui-sdk/release-check.test.mjs'],
  mutations: [
    { name: 'the files excused from the loopback class are excused from the private-host class too',
      find: "re: /\\b[\\w.-]+\\.(?:internal|corp|local)\\b/i },", replace: "re: /\\b[\\w.-]+\\.(?:internal|corp|local)\\b/i, exempt: ['scripts/motion.mjs', 'scripts/launch-core.mjs', 'fixtures/harness/launch.test.mjs'] }," },
    { name: 'the private-host class is dropped',
      find: "    { label: 'private-host', re: /\\b[\\w.-]+\\.(?:internal|corp|local)\\b/i },\n", replace: '' },
    { name: 'the loopback class is dropped',
      find: loop, replace: "{ label: 'loopback', re: /(?!)/," },
    { name: 'the loopback class excuses every file',
      find: loop, replace: loop.replace('re:', 'scope: [], re:') },
  ],
};
