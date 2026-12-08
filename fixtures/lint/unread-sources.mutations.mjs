// Planted breaks for adherence-lint's account of what it read (fixtures/lint/unread-sources.test.mjs):
// a .ts file is read as script, and a file of a type no section reads is named in one SKIP row
// unless its type is on the closed list of silence.
//   node scripts/mutation-run.mjs fixtures/lint/unread-sources.mutations.mjs
const SRC = "const SRC_EXTS = new Set(['.html', '.css', '.jsx', '.tsx', '.js', '.ts']);";
const JSY = "const JSY_EXTS = new Set(['.jsx', '.tsx', '.js', '.ts']);";
const COLLECT = '      } else if (!SILENT_EXTS.has(ext)) unread.push(p);';
const IMAGES = "  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.ico', '.bmp', '.svg', // images";
const DATA = "  '.json', '.md', '.txt', '.pdf', '.map', '.csv', '.yml', '.yaml', // data and documents";
const TOOLS = "  '.mjs', '.cjs', '.mts', '.cts', // module scripts";
const CAP = 'const UNREAD_TYPES_SHOWN = 12;';
const ROW = "  add('SKIP', 'unreadable-values', '(src)',\n    `${unread.length} file(s) under --src were not read:";
const CALL = '  checkUnreadSources(unread, rel);\n';

export default {
  target: 'scripts/adherence-lint.mjs',
  copy: ['scripts', 'fixtures/lint', 'design-lock.schema.json'],
  test: ['node', '--test', 'fixtures/lint/unread-sources.test.mjs'],
  mutations: [
    // ---- .ts
    { name: 'a .ts file is not read, and nothing says so', find: SRC, replace: SRC.replace(", '.ts'", '') },
    { name: 'a .ts file is read, but not by the script rules', find: JSY, replace: JSY.replace(", '.ts'", '') },
    // ---- an extension in capitals
    { name: 'an extension in capitals is another type', find: '      const lower = entry.toLowerCase();\n', replace: '      const lower = entry;\n' },
    { name: 'the row shows a type in the case the file wrote it', find: "const ext = extname(abs).toLowerCase() || '(no extension)';", replace: "const ext = extname(abs) || '(no extension)';" },
    // ---- which files are named
    { name: 'no unread file is collected', find: COLLECT, replace: '      }' },
    { name: 'only the types the lint has heard of are named', find: COLLECT, replace: "      } else if (['.htm', '.vue', '.svelte', '.astro', '.mdx', '.scss', '.sass', '.less'].includes(ext)) unread.push(p);" },
    { name: 'a markup type is put on the list of silence', find: IMAGES, replace: IMAGES.replace("'.svg',", "'.svg', '.vue',") },
    { name: 'a stylesheet language is put on the list of silence', find: IMAGES, replace: IMAGES.replace("'.svg',", "'.svg', '.scss',") },
    { name: 'an image type is left off the list of silence', find: IMAGES, replace: IMAGES.replace(" '.svg',", '') },
    { name: 'a font type is left off the list of silence', find: "  '.woff', '.woff2', '.ttf', '.otf', '.eot', // fonts", replace: "  '.woff', '.ttf', '.otf', '.eot', // fonts" },
    { name: 'a document type is left off the list of silence', find: DATA, replace: DATA.replace(" '.md',", '') },
    { name: 'module scripts are named again', find: TOOLS, replace: '  // module scripts' },
    { name: 'a typed module script is named', find: TOOLS, replace: TOOLS.replace(", '.mts', '.cts'", '') },
    { name: 'a file the lint reads is named as unread too', find: "replace(/\\r(?!\\n)/g, '\\n') });\n", replace: "replace(/\\r(?!\\n)/g, '\\n') });\n        unread.push(p);\n" },
    { name: 'a minified bundle is read', find: "      else if (lower.endsWith('.min.js')) continue;\n", replace: '' },
    { name: 'a preview bundle is read', find: "      if (lower.endsWith('.preview.html')) continue;\n", replace: '' },
    { name: 'a file with no extension is a type with an empty name', find: " || '(no extension)';", replace: ';' },
    // ---- the row
    { name: 'the check is never called', find: CALL, replace: '' },
    { name: 'the row is a warning', find: ROW, replace: ROW.replace("add('SKIP'", "add('WARN'") },
    { name: 'the row fails the run', find: ROW, replace: ROW.replace("add('SKIP'", "add('ERROR'") },
    { name: 'the row is filed under another section', find: ROW, replace: ROW.replace("'unreadable-values'", "'raw-hex'") },
    { name: 'the row counts types, not files', find: ROW, replace: ROW.replace('${unread.length} file(s)', '${byType.size} file(s)') },
    { name: 'a tree with nothing unread still gets a row', find: '  if (unread.length === 0) return;\n', replace: '' },
    { name: 'the count of a type is never added up', find: '    byType.get(ext).count += 1;\n', replace: '' },
    { name: 'the file shown for a type is its last', find: 'if (!byType.has(ext)) byType.set(ext, { count: 0, first: rel(abs) });', replace: 'byType.set(ext, { count: byType.get(ext)?.count ?? 0, first: rel(abs) });' },
    { name: 'the file shown is the first the walk met', find: 'for (const abs of [...unread].sort()) {', replace: 'for (const abs of unread) {' },
    { name: 'the row shows absolute paths', find: '{ count: 0, first: rel(abs) }', replace: '{ count: 0, first: abs }' },
    { name: 'the row does not say unchecked is not clean', find: ' — no section reads these file types, so they are unchecked, not clean`', replace: '`' },
    // ---- the row cannot flood
    { name: 'every type is listed, however many', find: 'types.slice(0, UNREAD_TYPES_SHOWN).map(', replace: 'types.map(' },
    { name: 'one type fewer is listed', find: CAP, replace: 'const UNREAD_TYPES_SHOWN = 11;' },
    { name: 'one type more is listed', find: CAP, replace: 'const UNREAD_TYPES_SHOWN = 13;' },
    { name: 'the types past the cap are dropped without a word', find: '  if (rest.length) shown.push(', replace: '  if (false) shown.push(' },
    { name: 'the files past the cap are counted as types', find: 'rest.reduce((n, [, t]) => n + t.count, 0)', replace: 'rest.length' },
    // ---- the receipt does not read a file
    { name: 'a file the receipt holds by hash is silent again', find: CALL, replace: '  checkUnreadSources(unread.filter((p) => !Object.keys(lock.meta?.provenance?.artifacts ?? {}).some((a) => p.endsWith(a))), rel);\n' },
  ],
};
