// Planted breaks for how operability-audit.mjs starts the browser.
//   node scripts/mutation-run.mjs fixtures/harness/launch-operable.mutations.mjs
// The suite named below must fail for every one. A break that no longer applies fails the run.
export default {
  "target": "scripts/operability-audit.mjs",
  "copy": [
    "scripts",
    "fixtures/harness",
    "runtime/ui-sdk"
  ],
  "test": [
    "node",
    "--test",
    "--test-name-pattern=operability-audit\\.mjs|no script starts a browser|every script that loads the browser package",
    "fixtures/harness/launch.test.mjs",
    "fixtures/harness/launch-cli.test.mjs"
  ],
  "mutations": [
    {
      "name": "operable: a direct launch is put back beside the helper",
      "find": "started.set(kind, await launchBrowser(chromium, { target: url, channel: CHROMIUM_CHANNEL, fileAccess: true, acceptNoSandbox: args.acceptNoSandbox }));",
      "replace": "started.set(kind, { browser: await chromium.launch({ headless: true, channel: CHROMIUM_CHANNEL, args: ['--allow-file-access-from-files'] }), policy: { target: 'local', sandbox: 'off', fileAccess: true, accepted: null } });"
    },
    {
      "name": "operable: one browser serves every screen, whatever the first one was",
      "find": "const kind = targetKind(url);",
      "replace": "const kind = 'any';"
    },
    {
      "name": "operable: the flag is parsed and never reaches the launch",
      "find": "fileAccess: true, acceptNoSandbox: args.acceptNoSandbox }));",
      "replace": "fileAccess: true, acceptNoSandbox: false }));"
    },
    {
      "name": "operable: the downgrade is accepted without being asked",
      "find": "readyTimeout: 15000, acceptNoSandbox: false, help: false };",
      "replace": "readyTimeout: 15000, acceptNoSandbox: true, help: false };"
    },
    {
      "name": "operable: the report drops the launch record",
      "find": "        launch: { ...launchPolicy, landed },\n",
      "replace": ""
    },
    {
      "name": "operable: an accepted downgrade is not said on the terminal",
      "find": "      if (accepted) console.error(`operable note: sandbox off for every screen that is not local, accepted by ${accepted}`);\n",
      "replace": ""
    },
    {
      "name": "operable: the flag is accepted by how it begins",
      "find": "else if (a === ACCEPT_NO_SANDBOX) args.acceptNoSandbox = true;",
      "replace": "else if (a.startsWith('--accept')) args.acceptNoSandbox = true;"
    },
    {
      "name": "operable: the downgrade is accepted from the environment",
      "find": "readyTimeout: 15000, acceptNoSandbox: false, help: false };",
      "replace": "readyTimeout: 15000, acceptNoSandbox: Boolean(process.env.ACCEPT_NO_SANDBOX), help: false };"
    },
    {
      "name": "operable: the downgrade is accepted by a field of the lock",
      "find": "fileAccess: true, acceptNoSandbox: args.acceptNoSandbox }));",
      "replace": "fileAccess: true, acceptNoSandbox: args.acceptNoSandbox || lock.meta?.acceptNoSandbox === true }));"
    },
    {
      "name": "operable: a file and a loopback page share one browser, and its file access",
      "find": "const kind = targetKind(url);",
      "replace": "const kind = targetKind(url) === 'remote' ? 'remote' : 'local';"
    },
    {
      "name": "operable: where the main frame goes is not watched",
      "find": "const landing = watchLanding(page, launchPolicy, {",
      "replace": "const landing = (() => ({ left: () => null, landed: () => 'file', done() {} }))({"
    },
    {
      "name": "operable: the report does not say where the page landed",
      "find": "        launch: { ...launchPolicy, landed },\n",
      "replace": "        launch: launchPolicy,\n"
    },
    {
      "name": "operable: a browser that cannot open a page is a setup error with its stack",
      "find": "        await context?.close().catch(() => {});\n",
      "replace": "        throw err;\n"
    },
    {
      "name": "operable: a page that left is waited on: the browsers are closed first, and then the run ends",
      "find": "        process.exit(5);\n      } });",
      "replace": "        Promise.all([...started.values()].map((s) => s.browser.close())).then(() => process.exit(5));\n      } });"
    },
    {
      "name": "operable: a page that left ends the run as a pass",
      "find": "        process.exit(5);\n      } });",
      "replace": "        process.exit(0);\n      } });"
    },
    {
      "name": "operable: a page that left ends the run without a word",
      "find": "        console.error(`${tag} exit 5 (render failure/environment): ${why}.`);\n        process.exit(5);",
      "replace": "        process.exit(5);"
    }
  ]
};
