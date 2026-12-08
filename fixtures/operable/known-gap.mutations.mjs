// Planted break for the known gap of the vendored runtime (a radio group inside ui-field).
//   node scripts/mutation-run.mjs fixtures/operable/known-gap.mutations.mjs
// The gap depends on which module is loaded first, and each fixture page writes one order down.
// The suite named below must fail when that order is turned round: a test that passed either way
// would be the test that failed once on a Linux runner. A break that no longer applies fails the run.
export default {
  "target": "fixtures/operable/known-gap-field-first.html",
  "copy": [
    "scripts",
    "fixtures/operable",
    "runtime/ui-sdk"
  ],
  "test": [
    "node",
    "--test",
    "--test-name-pattern=known gap",
    "fixtures/operable/operability.test.mjs"
  ],
  "mutations": [
    {
      "name": "known gap: the group's module is loaded before the field's",
      "find": "  await import('../../runtime/ui-sdk/web/field.js');\n  await import('../../runtime/ui-sdk/web/radio.js');",
      "replace": "  await import('../../runtime/ui-sdk/web/radio.js');\n  await import('../../runtime/ui-sdk/web/field.js');"
    }
  ]
};
