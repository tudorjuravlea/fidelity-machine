// Planted breaks for fixtures/docs/setup-check.test.mjs, in setup-check.
//   node scripts/mutation-run.mjs fixtures/docs/setup-check.mutations.mjs
export const COPY = ['scripts', 'fixtures/docs', 'fixtures/motion', 'runtime', 'package.json'];
export const TEST = ['node', '--test', 'fixtures/docs/setup-check.test.mjs'];

export default {
  target: 'scripts/setup-check.mjs',
  copy: COPY,
  test: TEST,
  mutations: [
    { name: 'an optional tool that is absent fails set-up', find: '  absent.push(tool);\n', replace: '  absent.push(tool);\n  problems.push({ line: `[MISSING] ${tool}`, remedies: [add] });\n' },
    { name: 'an optional tool that is absent gets the failure mark', find: 'optional.push(`[absent]  ${tool} — ', replace: 'optional.push(`[MISSING] ${tool} — ' },
    { name: 'the bundler is not looked at', find: "  { tool: 'esbuild', without: 'build-component-fixture.mjs and ui-sdk.mjs update exit 2', add: `cd ${SKILL_ROOT} && npm i esbuild` },\n", replace: '' },
    { name: 'the encoder is not looked at', find: "  { tool: 'ffmpeg', env: 'FFMPEG', without: 'motion.mjs export and activity.mjs exit 2 (motion.mjs check and stills run without it)', add: 'install ffmpeg on PATH, or set FFMPEG to its executable' },\n", replace: '' },
    { name: 'an executable is taken as found without looking on the disk', find: 'if (dir && existsSync(path.join(dir, exe))) return', replace: 'if (dir) return' },
    { name: 'FFMPEG is not read', find: ': named !== undefined;', replace: ': false;' },
    { name: 'FFPROBE is not read', find: "{ tool: 'ffprobe', env: 'FFPROBE',", replace: "{ tool: 'ffprobe', env: 'FFPROBE_PATH'," },
    { name: 'FFPROBE is read as a path only: a command name in it is called absent while activity.mjs runs', find: "env: 'FFPROBE', command: true,", replace: "env: 'FFPROBE'," },
    { name: 'a path in FFPROBE is looked up on PATH as if it were a name', find: 'command ? hasFolder', replace: 'command ? false' },
    { name: 'a command name in FFPROBE is passed over for the default name', find: '  const at = onPath(named || name);', replace: '  const at = onPath(name);' },
    { name: 'FFMPEG is read as a command name too: setup-check says [ok] where the export refuses', find: ': named !== undefined;', replace: ': hasFolder;' },
    { name: 'an empty FFMPEG is read as not set', find: ': named !== undefined;', replace: ': Boolean(named);' },
    { name: 'with a command name in FFMPEG the line still says activity.mjs stops', find: 'const [stops, toAdd] = found.asCommand', replace: 'const [stops, toAdd] = false' },
    { name: 'the line says activity.mjs runs when the system would not find the name either', find: 'asCommand: onPath(named || name) };', replace: 'asCommand: named || name };' },
    { name: 'react-dom is looked for as react', find: 'found = { at: requireFromSkill.resolve(tool) }; }', replace: "found = { at: requireFromSkill.resolve(tool === 'react-dom' ? 'react' : tool) }; }" },
    { name: 'the line for react says neither what stops nor how to add it', find: "  { tool: 'react', without: 'build-component-fixture.mjs cannot bundle a React fixture', add: `cd ${SKILL_ROOT} && npm i react react-dom` },", replace: "  { tool: 'react', without: '', add: '' }," },
    { name: 'an FFMPEG that leads nowhere is taken on trust', find: '    if (existsSync(named)) return { at: named };', replace: '    return { at: named };' },
    { name: 'the line for an absent tool does not say what stops', find: '. Without it: ${stops}. To add:', replace: '. To add:' },
    { name: 'the line for an absent tool does not say how to add it', find: '. To add: ${toAdd}`', replace: '`' },
    { name: 'the verdict does not say what is not available', find: "if (absent.length > 0) notes.push(", replace: 'if (false) notes.push(' },
    { name: 'a warning is left out of the verdict: "all checks passed" beside a warning', find: "if (warnings.length > 0) notes.push(`${warnings.length} warning(s) above`);\n", replace: '' },
    { name: 'the optional tools are reported only when set-up is ready', find: "console.log('  optional (render, lint, diff and verify run without these):');\nfor (const line of optional) console.log(`  ${line}`);\n", replace: "if (problems.length === 0) { console.log('  optional (render, lint, diff and verify run without these):');\nfor (const line of optional) console.log(`  ${line}`); }\n" },
    { name: 'an absent optional tool hides a missing core package', find: 'if (problems.length > 0) {\n  const remedies', replace: 'if (problems.length > 0 && absent.length === 0) {\n  const remedies' },
  ],
};
