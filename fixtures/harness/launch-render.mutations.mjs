// Planted breaks for how render.mjs starts the browser.
//   node scripts/mutation-run.mjs fixtures/harness/launch-render.mutations.mjs
// The suite named below must fail for every one. A break that no longer applies fails the run.
export default {
  "target": "scripts/render.mjs",
  "copy": [
    "scripts",
    "fixtures/harness"
  ],
  "test": [
    "node",
    "--test",
    "--test-name-pattern=render\\.mjs|no script starts a browser|every script that loads the browser package",
    "fixtures/harness/launch.test.mjs",
    "fixtures/harness/launch-cli.test.mjs"
  ],
  "mutations": [
    {
      "name": "render: a direct launch is put back beside the helper",
      "find": "({ browser, policy: launchPolicy } = await launchBrowser(chromium, { target: url, channel: CHROMIUM_CHANNEL, fileAccess: true, acceptNoSandbox: args.acceptNoSandbox }));",
      "replace": "browser = await chromium.launch({ headless: true, channel: CHROMIUM_CHANNEL, args: ['--allow-file-access-from-files'] }); launchPolicy = { target: 'local', sandbox: 'off', fileAccess: true, accepted: null };"
    },
    {
      "name": "render: every screen is launched as a local file",
      "find": "launchBrowser(chromium, { target: url, channel: CHROMIUM_CHANNEL",
      "replace": "launchBrowser(chromium, { target: 'file:///', channel: CHROMIUM_CHANNEL"
    },
    {
      "name": "render: the flag is parsed and never reaches the launch",
      "find": "fileAccess: true, acceptNoSandbox: args.acceptNoSandbox }));",
      "replace": "fileAccess: true, acceptNoSandbox: false }));"
    },
    {
      "name": "render: the downgrade is accepted without being asked",
      "find": "const args = { lock: null, screen: null, acceptNoSandbox: false };",
      "replace": "const args = { lock: null, screen: null, acceptNoSandbox: true };"
    },
    {
      "name": "render: the geometry report drops the launch record",
      "find": "      launch: { ...launchPolicy, landed },\n",
      "replace": ""
    },
    {
      "name": "render: an accepted downgrade is not said on the terminal",
      "find": "      if (launchPolicy.accepted) console.error(`render note: sandbox off for this screen, accepted by ${launchPolicy.accepted}`);\n",
      "replace": ""
    },
    {
      "name": "render: the flag is accepted by how it begins",
      "find": "else if (a === ACCEPT_NO_SANDBOX) args.acceptNoSandbox = true;",
      "replace": "else if (a.startsWith('--accept')) args.acceptNoSandbox = true;"
    },
    {
      "name": "render: the downgrade is accepted from the environment",
      "find": "const args = { lock: null, screen: null, acceptNoSandbox: false };",
      "replace": "const args = { lock: null, screen: null, acceptNoSandbox: Boolean(process.env.ACCEPT_NO_SANDBOX) };"
    },
    {
      "name": "render: the downgrade is accepted by a field of the lock",
      "find": "fileAccess: true, acceptNoSandbox: args.acceptNoSandbox }));",
      "replace": "fileAccess: true, acceptNoSandbox: args.acceptNoSandbox || lock.meta?.acceptNoSandbox === true }));"
    },
    {
      "name": "render: where the main frame goes is not watched",
      "find": "const landing = watchLanding(page, launchPolicy, {",
      "replace": "const landing = (() => ({ left: () => null, landed: () => 'file', done() {} }))({"
    },
    {
      "name": "render: a page that left is waited on: the browser is closed first, and then the run ends",
      "find": "      process.exit(EXIT.RENDER);\n    } });",
      "replace": "      browser.close().then(() => process.exit(EXIT.RENDER));\n    } });"
    },
    {
      "name": "render: the report does not say where the page landed",
      "find": "      launch: { ...launchPolicy, landed },\n",
      "replace": "      launch: launchPolicy,\n"
    },
    {
      "name": "render: a browser that cannot open a page is an unexpected error with its stack",
      "find": "      page = await context.newPage();\n    } catch (err) {\n      fail(EXIT.RENDER,",
      "replace": "      page = await context.newPage();\n    } catch (err) {\n      throw err; fail(EXIT.RENDER,"
    },
    {
      "name": "render: a page that left ends the run as a pass",
      "find": "      process.exit(EXIT.RENDER);\n    } });",
      "replace": "      process.exit(EXIT.PASS);\n    } });"
    },
    {
      "name": "render: a page that left ends the run without a word",
      "find": "      console.error(`exit 5 (render failure/environment): ${why}.${wrote ? ' The files already written for this screen are of the page before it left.' : ''}`);\n",
      "replace": ""
    }
  ]
};
