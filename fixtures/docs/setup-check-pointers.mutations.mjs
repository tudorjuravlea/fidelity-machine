// Planted breaks for fixtures/docs/setup-check.test.mjs, in a script that sends its reader to
// setup-check: the message must be about something setup-check reports on.
//   node scripts/mutation-run.mjs fixtures/docs/setup-check-pointers.mutations.mjs
// Only the test that reads the messages is run: the one that hides the bundler quotes this message
// word for word, and would catch these breaks for a reason that is not the one being proved.
// Not here, because no test can tell: a message that names a tool setup-check knows in passing
// ("tar is missing (esbuild is fine)") and is about another one.
import { COPY } from './setup-check.mutations.mjs';

const MESSAGE = "die('esbuild is missing: run scripts/setup-check.mjs')";

export default {
  target: 'scripts/ui-sdk.mjs',
  copy: COPY,
  test: ['node', '--test', '--test-name-pattern', 'every message that names setup-check', 'fixtures/docs/setup-check.test.mjs'],
  mutations: [
    { name: 'the reader is sent to setup-check for a tool it has never heard of', find: MESSAGE, replace: "die('tar is missing: run scripts/setup-check.mjs')" },
    { name: 'the reader is sent to setup-check with no word on what is missing', find: MESSAGE, replace: "die('cannot bundle: run scripts/setup-check.mjs')" },
    { name: 'an unknown tool, and "try" where the others say "run"', find: MESSAGE, replace: "die('tar is missing: try scripts/setup-check.mjs')" },
    { name: 'an unknown tool, and no verb at all', find: MESSAGE, replace: "die('tar is missing — scripts/setup-check.mjs prints the install command')" },
    { name: 'an unknown tool, and the script named with node in front', find: MESSAGE, replace: "die('tar is missing: run node scripts/setup-check.mjs')" },
  ],
};
