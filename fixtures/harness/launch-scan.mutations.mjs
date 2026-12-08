// Planted breaks for the scan that holds every script to the launch helper: the scan lives in the
// launch tests, so the file broken here is the test file, and its own cases must notice.
//   node scripts/mutation-run.mjs fixtures/harness/launch-scan.mutations.mjs
// The suite named below must fail for every one. A break that no longer applies fails the run.
const strip = "const withoutComments = (src) => src.replace(/^[ \\t]*\\/\\/.*$/gm, '').replace(/^[ \\t]*\\/\\*[\\s\\S]*?\\*\\//gm, '');";
export default {
  target: 'fixtures/harness/launch.test.mjs',
  copy: ['scripts', 'fixtures/harness'],
  test: ['node', '--test', 'fixtures/harness/launch.test.mjs'],
  mutations: [
    { name: 'scan: a block comment may open anywhere on a line, so a string holding one swallows the code after it',
      find: strip, replace: "const withoutComments = (src) => src.replace(/\\/\\*[\\s\\S]*?\\*\\//g, '').replace(/^[ \\t]*\\/\\/.*$/gm, '');" },
    { name: 'scan: block comments go before line comments, so a line comment holding one opens a block',
      find: strip, replace: "const withoutComments = (src) => src.replace(/^[ \\t]*\\/\\*[\\s\\S]*?\\*\\//gm, '').replace(/[ \\t]*\\/\\*[\\s\\S]*?\\*\\//g, '').replace(/^[ \\t]*\\/\\/.*$/gm, '');" },
    { name: 'scan: everything is a comment (nothing is read)',
      find: strip, replace: "const withoutComments = () => '';" },
  ],
};
