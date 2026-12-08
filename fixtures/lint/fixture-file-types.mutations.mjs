// Planted breaks for the release check's admission of the lint fixtures' file types
// (fixtures/lint/fixture-file-types.test.mjs): two text types, under fixtures/lint/ only.
//   node scripts/mutation-run.mjs fixtures/lint/fixture-file-types.mutations.mjs
const ADMIT = "    if (SHIP_LINT_FIXTURE_SUFFIXES.has(ext) && rel.startsWith('fixtures/lint/')) continue;";
const TYPES = "const SHIP_LINT_FIXTURE_SUFFIXES = new Set(['.tsx', '.ts']);";

export default {
  target: 'scripts/release-check.mjs',
  copy: ['scripts', 'fixtures/lint', 'CONTRACT.md', 'package.json'],
  test: ['node', '--test', 'fixtures/lint/fixture-file-types.test.mjs'],
  mutations: [
    { name: 'the fixture file types are not admitted', find: `${ADMIT}\n`, replace: '' },
    { name: 'the two types ship from anywhere in the tree', find: ADMIT, replace: ADMIT.replace(" && rel.startsWith('fixtures/lint/')", '') },
    { name: 'the two types ship from anywhere under fixtures', find: ADMIT, replace: ADMIT.replace("'fixtures/lint/'", "'fixtures/'") },
    { name: 'a folder whose name starts like the fixtures folder is admitted too', find: ADMIT, replace: ADMIT.replace("'fixtures/lint/'", "'fixtures/lint'") },
    { name: 'every file type ships from the fixtures folder', find: ADMIT, replace: ADMIT.replace('SHIP_LINT_FIXTURE_SUFFIXES.has(ext) && ', '') },
    { name: 'a .tsx fixture is refused', find: TYPES, replace: TYPES.replace("'.tsx', ", '') },
    { name: 'a .ts fixture is refused', find: TYPES, replace: TYPES.replace(", '.ts'", '') },
    { name: 'a .vue file ships from the fixtures folder too', find: TYPES, replace: TYPES.replace("'.ts']", "'.ts', '.vue']") },
  ],
};
