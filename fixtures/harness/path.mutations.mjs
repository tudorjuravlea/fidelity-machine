// Planted breaks for scripts/path-core.mjs: a path turned into an open file.
//   node scripts/mutation-run.mjs fixtures/harness/path.mutations.mjs
// The suite named below must fail for every one. A break that no longer applies fails the run.
export default {
  "target": "scripts/path-core.mjs",
  "copy": [
    "scripts",
    "fixtures/harness",
    "fixtures/motion",
    "runtime/motion",
    "design-lock.schema.json",
    "package.json"
  ],
  "test": [
    "node",
    "--test",
    "fixtures/harness/path.test.mjs"
  ],
  "mutations": [
    {
      "name": "the type is read from the name asked for, not from the real file",
      "find": "path.extname(real).toLowerCase()",
      "replace": "path.extname(asked).toLowerCase()"
    },
    {
      "name": "inside is a string prefix: a folder beside the base that starts like it passes",
      "find": "    const r = path.relative(dir, p);\n    return r === '' || (r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r));",
      "replace": "    return p.startsWith(dir);"
    },
    {
      "name": "a name that starts with two dots is taken for the folder above",
      "find": "r !== '..' && !r.startsWith(`..${path.sep}`)",
      "replace": "!r.startsWith('..')"
    },
    {
      "name": "the real path behind a link is not held to the base",
      "find": "    if (!within(base, real)) return { refused: 'outside' };\n",
      "replace": ""
    },
    {
      "name": "a path that leaves the base is looked up before it is refused",
      "find": "    if (!within(base, asked)) return { refused: 'outside' };\n",
      "replace": ""
    },
    {
      "name": "an extension in capitals is another type",
      "find": "path.extname(real).toLowerCase()",
      "replace": "path.extname(real)"
    },
    {
      "name": "a folder is treated as something to open",
      "find": "    if (before.isDirectory()) return { directory: real };\n",
      "replace": ""
    },
    {
      "name": "a pipe is opened",
      "find": "    if (!before.isFile()) return { refused: 'not-a-file' };\n",
      "replace": ""
    },
    {
      "name": "the cap is not applied",
      "find": "opened.size > maxBytes ? 'too-large' : null",
      "replace": "null"
    },
    {
      "name": "a file exactly at the cap is refused",
      "find": "opened.size > maxBytes",
      "replace": "opened.size >= maxBytes"
    },
    {
      "name": "the file opened is not compared with the file at the path",
      "find": "opened.dev === now.dev && opened.ino === now.ino && ",
      "replace": ""
    },
    {
      "name": "the path is not resolved again after opening",
      "find": " && fs.realpathSync(real) === real",
      "replace": ""
    },
    {
      "name": "what was opened is not held to be a regular file",
      "find": "const same = opened.isFile() && ",
      "replace": "const same = "
    },
    {
      "name": "a refused file is left open",
      "find": "if (refused) { fs.closeSync(fd); return { refused }; }",
      "replace": "if (refused) return { refused };"
    },
    {
      "name": "the folder above the base, asked for by its own two dots, counts as inside",
      "find": "(r !== '..' && !r.startsWith(",
      "replace": "(!r.startsWith("
    },
    {
      "name": "whatever the disk refuses is reported as missing",
      "find": "    return { refused: 'unreadable' };",
      "replace": "    return { missing: true };"
    }
  ]
};
