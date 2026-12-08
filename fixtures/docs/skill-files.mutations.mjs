// Planted breaks for fixtures/docs/skill-files.test.mjs, in the template every SKILL.md is made from.
//   node scripts/mutation-run.mjs fixtures/docs/skill-files.mutations.mjs
export const COPY = ['skill-template.md', 'skill-scaffold', 'references', 'scripts', 'fixtures/docs', 'CONTRACT.md', 'package.json'];
export const TEST = ['node', '--test', 'fixtures/docs/skill-files.test.mjs'];

const DELEGATION = '| Handing capture, repair or verification to cheaper agents (one builds, another attacks) | `ENGINE/references/delegation.md` |\n';

export default {
  target: 'skill-template.md',
  copy: COPY,
  test: TEST,
  mutations: [
    { name: 'the module index loses the line for a reference nothing else names', find: DELEGATION, replace: '' },
    { name: 'a reference is named only with a folder it is not in', find: DELEGATION, replace: '| Handing work to cheaper agents | ENGINE/refs/delegation.md |\n' },
    { name: 'a reference is named only inside a web address', find: DELEGATION, replace: '\nSee https://example.com/old/delegation.md for history.\n' },
    { name: 'a reference is named only inside an HTML comment', find: DELEGATION, replace: '<!-- delegation.md was here -->\n' },
    { name: 'a reference is named in letters of another case', find: 'run the capture flow (`ENGINE/references/spec-capture.md`)', replace: 'run the capture flow (`ENGINE/references/Spec-Capture.md`)' },
    { name: 'the scripts folder is misnamed in a path with a blank in it', find: '`node ENGINE/scripts/<name>.mjs --lock LOCK [--screen <id>]`', replace: '`node ENGINE/script/<name>.mjs --lock LOCK [--screen <id>]`' },
    { name: 'a ledger is named without the folder it is in', find: '`captures/{{CAPTURE_NAME}}/BRAND-FACTS.md`, never invented', replace: '`{{CAPTURE_NAME}}/BRAND-FACTS.md`, never invented' },
    { name: 'the index names a reference by a name that is not its file', find: '`ENGINE/references/device-mockups.md`', replace: '`ENGINE/references/device-mockup.md`' },
    { name: 'the index names a skill file the scaffold does not write', find: '`references/playbook.md`', replace: '`references/playbooks.md`' },
    { name: 'a ledger is named in a folder it is not in', find: '`captures/{{CAPTURE_NAME}}/GATE-BLIND-SPOTS.md`', replace: '`GATE-BLIND-SPOTS/{{CAPTURE_NAME}}.md`' },
    { name: 'the sentence an excuse was written for is gone', find: '`MANIFEST.json`', replace: 'its manifest' },
    { name: 'a capital in the name', find: 'name: {{SYSTEM_NAME}}', replace: 'name: Skill-{{SYSTEM_NAME}}' },
    { name: 'the name is the capture, not the folder', find: 'name: {{SYSTEM_NAME}}', replace: 'name: {{CAPTURE_NAME}}' },
    { name: 'the description no longer says the skill is never triggered automatically', find: ' NEVER trigger automatically on generic design or UI tasks.', replace: '' },
    { name: 'the description grows past what a skill may carry', find: ' Invoke explicitly.\n---', replace: ` Invoke explicitly. ${'It also covers one more kind of request. '.repeat(20)}\n---` },
    { name: 'the entry file grows past its ceiling', find: '## Hard rules\n', replace: `## Hard rules\n\n${'One more paragraph every session now loads, whether it needs it or not. '.repeat(40)}\n` },
  ],
};
