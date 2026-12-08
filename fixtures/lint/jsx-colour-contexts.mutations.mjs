// Planted breaks for adherence-lint's reading of a hex in script and JSX
// (fixtures/lint/jsx-colour-contexts.test.mjs). The first group puts back the defects this reader
// was written to remove: a name, a word, a stray character, a pair of tags written in strings or
// a bare hex that hides a colour, and a scan that runs to the end of the file. The rest loosen or
// drop one of the two positions that are quiet: the suite must notice a colour that goes silent
// and copy that starts to fire.
//   node scripts/mutation-run.mjs fixtures/lint/jsx-colour-contexts.mutations.mjs
const SPANS = '  const spans = jsxCopySpans(buf);\n';
const IS_COPY = "const isCopy = (attr) => TEXT_ATTRS.has(attr) || attr === 'key' || attr === 'data-testid';";
const LITERAL = "const COPY_LITERAL = /^\\{\\s*(?:\"([^\"\\n\\\\]*)\"|'([^'\\n\\\\]*)'|`([^`\\n\\\\$]*)`)\\s*\\}$/;";
const QUOTED = "      if (isCopy(attr) && !value.includes('\\n') && !ONLY_HEX.test(value)) copy.push([i + 2, end - 1]);\n";
const BRACED = '      if (literal && !ONLY_HEX.test(literal[1] ?? literal[2] ?? literal[3])) copy.push([i + 1, end]);\n';
const TEXT = '    if (!NOT_TEXT.test(span) && !ONLY_HEX.test(span)) spans.push([from, to]);';
const NOT_TEXT = "const NOT_TEXT = /[\"'`;=(]/;";
const SKIP = '    if (untrusted.has(e.name) || /^(?:style|script)$/i.test(e.name)) continue;';
const IS_TEXT = "const isText = (c) => c !== '<' && c !== '>' && c !== '{' && c !== '}';";

export default {
  target: 'scripts/adherence-lint.mjs',
  copy: ['scripts', 'fixtures/lint', 'design-lock.schema.json'],
  test: ['node', '--test', 'fixtures/lint/jsx-colour-contexts.test.mjs'],
  mutations: [
    // ---- the defects, put back
    {
      name: 'a name hides its value: anything assigned to title, alt, placeholder or key is copy',
      find: SPANS,
      replace: SPANS + "  for (const m of buf.matchAll(/\\b(?:title|alt|placeholder|key)\\s*[=:]\\s*([\"'`])[^\\n]*?\\1/g)) spans.push([m.index, m.index + m[0].length]);\n",
    },
    {
      name: 'a word hides a colour: a hex after a capitalised word is copy',
      find: SPANS,
      replace: SPANS + '  for (const m of buf.matchAll(/\\b[A-Z][A-Za-z]* #/g)) spans.push([m.index, m.index + m[0].length]);\n',
    },
    {
      name: 'a stray backtick hides what is below it: text is in or out of a template by a count from the top of the file',
      find: SPANS,
      replace: SPANS + "  { let at = 0; buf.split('`').forEach((part, n) => { if (n > 0 && n % 2 === 0) spans.push([at, at + part.length]); at += part.length + 1; }); }\n",
    },
    { name: 'two tags written in strings hide the code between them: any span beside a tag is text', find: TEXT, replace: TEXT.replace('!NOT_TEXT.test(span) && ', '') },
    { name: 'an element whose text is only a hex hides it', find: TEXT, replace: TEXT.replace(' && !ONLY_HEX.test(span)', '') },
    { name: 'a quoted text attribute that is only a hex hides it', find: QUOTED, replace: QUOTED.replace(' && !ONLY_HEX.test(value)', '') },
    { name: 'a text attribute in braces that is only a hex hides it', find: BRACED, replace: '      if (literal) copy.push([i + 1, end]);\n' },
    { name: 'a "<name" with no ">" is read to the end of the file, once for each', find: 'for (const t of openTagsOf(buf, true, TAG_SCAN_CAP)) {', replace: 'for (const t of openTagsOf(buf, true)) {' },
    // ---- what ends text
    { name: 'a double quote does not end text', find: NOT_TEXT, replace: NOT_TEXT.replace('"', '') },
    { name: 'an apostrophe does not end text', find: NOT_TEXT, replace: NOT_TEXT.replace("'", '') },
    { name: 'a backtick does not end text', find: NOT_TEXT, replace: NOT_TEXT.replace('`', '') },
    { name: 'a semicolon does not end text', find: NOT_TEXT, replace: NOT_TEXT.replace(';', '') },
    { name: 'an equals sign does not end text', find: NOT_TEXT, replace: NOT_TEXT.replace(';=', ';') },
    { name: 'an opening parenthesis does not end text', find: NOT_TEXT, replace: NOT_TEXT.replace('(', '') },
    // ---- the rules are not applied, or applied to the wrong files
    { name: 'no position is quiet: every hex in a script file fires', find: '      if (isCopy(h.index)) continue;\n', replace: '' },
    { name: 'only a .tsx file is read by the position rules', find: 'const isCopy = JSY_EXTS.has(f.ext) ? jsHexIsCopy(buf) : () => false;', replace: "const isCopy = f.ext === '.tsx' ? jsHexIsCopy(buf) : () => false;" },
    { name: 'a script written inside a page is read by the position rules too', find: 'const isCopy = JSY_EXTS.has(f.ext) ? jsHexIsCopy(buf) : () => false;', replace: 'const isCopy = jsHexIsCopy(buf);' },
    // ---- position one: which attributes
    { name: 'no attribute is copy', find: IS_COPY, replace: 'const isCopy = () => false;' },
    { name: 'every attribute is copy', find: IS_COPY, replace: 'const isCopy = () => true;' },
    { name: 'the text attributes are not copy', find: IS_COPY, replace: "const isCopy = (attr) => attr === 'key' || attr === 'data-testid';" },
    { name: 'a key is not a name', find: IS_COPY, replace: "const isCopy = (attr) => TEXT_ATTRS.has(attr) || attr === 'data-testid';" },
    { name: 'a test id is not a name', find: IS_COPY, replace: "const isCopy = (attr) => TEXT_ATTRS.has(attr) || attr === 'key';" },
    { name: 'the attribute values of a tag are read and then dropped', find: '    for (const [from, to] of tag.copy) spans.push([t.index + from, t.index + to]);\n', replace: '' },
    // ---- position one: which values
    { name: 'a quoted value is not copy', find: QUOTED, replace: '' },
    { name: 'a quoted value that spans lines is copy', find: QUOTED, replace: QUOTED.replace("!value.includes('\\n') && ", '') },
    { name: 'any expression in braces is copy', find: 'const literal = isCopy(attr) && COPY_LITERAL.exec(tag.slice(i + 1, end));', replace: "const literal = isCopy(attr) && ['', 'x'];" },
    { name: 'a literal in braces is not copy', find: BRACED, replace: '' },
    { name: 'a template with an expression in it is copy', find: LITERAL, replace: LITERAL.replace('`([^`\\n\\\\$]*)`', '`([^`\\n\\\\]*)`') },
    { name: 'a template in braces is not copy', find: LITERAL, replace: LITERAL.replace('|`([^`\\n\\\\$]*)`', '') },
    { name: 'a single-quoted literal in braces is not copy', find: LITERAL, replace: LITERAL.replace("|'([^'\\n\\\\]*)'", '') },
    { name: 'a double-quoted literal in braces is not copy', find: LITERAL, replace: LITERAL.replace('"([^"\\n\\\\]*)"|', '') },
    // ---- position one: what a tag is
    { name: 'the value of an attribute may stand after a space', find: "    if (tag[i] !== '=') continue; // a bare attribute\n", replace: "    { const eq = /^\\s*=\\s*/.exec(tag.slice(i)); if (eq) tag = tag.slice(0, i) + '='.padStart(eq[0].length) + tag.slice(i + eq[0].length), i += eq[0].length - 1; }\n    if (tag[i] !== '=') continue; // a bare attribute\n" },
    { name: 'an attribute need not follow whitespace', find: '    if (j === i) return null; // an attribute follows whitespace\n', replace: '' },
    // ---- position two: text beside an element's own tags
    { name: 'the text after an opening tag is not copy', find: '    text(o.end, k);\n', replace: '' },
    { name: 'the text before a closing tag is not copy', find: '    text(k, e.at);\n', replace: '' },
    { name: 'everything between an opening tag and its closing tag is copy', find: '    let k = o.end;\n', replace: '    spans.push([o.end, e.at]);\n    let k = o.end;\n' },
    { name: 'text runs through an expression in braces', find: IS_TEXT, replace: "const isText = (c) => c !== '<' && c !== '>';" },
    { name: 'a self-closing tag opens an element', find: 'if (!tag.selfClosing) events.push(', replace: 'events.push(' },
    { name: 'a closing tag with nothing open is paired all the same', find: '    if (!openNow.get(e.name)) continue; // a closing tag with nothing to close\n', replace: '' },
    { name: 'the text of a style or script element is copy', find: SKIP, replace: '    if (untrusted.has(e.name)) continue;' },
    { name: 'a style element is known in lower case only', find: SKIP, replace: SKIP.replace('$/i.test', '$/.test') },
    { name: 'a name that also follows a "<" that is no tag keeps the element rule', find: SKIP, replace: '    if (/^(?:style|script)$/i.test(e.name)) continue;' },
  ],
};
