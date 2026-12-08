// Planted breaks for adherence-lint's reading of a colour inside a utility's arbitrary value
// (fixtures/lint/arbitrary-value-colours.test.mjs).
//   node scripts/mutation-run.mjs fixtures/lint/arbitrary-value-colours.mutations.mjs
const SPACED = "s.slice(from, to).replace(/_/g, ' ')";
const VALUE = "value: prev === '-' || ((prev === undefined || /[\\s\"'`:]/.test(prev)) && ARBITRARY_PROPERTY.test(s.slice(i + 1, i + 66)))";
const RESET = '    } else if (c === 32 || (c >= 9 && c <= 13)) open.length = 0;\n';
const CLASSES = "const CLASS_ATTRS = new Set(['class', ':class', 'v-bind:class', 'x-bind:class', 'class:list', 'classname']);";

export default {
  target: 'scripts/adherence-lint.mjs',
  copy: ['scripts', 'fixtures/lint', 'design-lock.schema.json'],
  test: ['node', '--test', 'fixtures/lint/arbitrary-value-colours.test.mjs'],
  mutations: [
    // ---- the underscore
    { name: 'underscores are never read as spaces', find: SPACED, replace: 's.slice(from, to)' },
    { name: 'only the first underscore of a value is read', find: SPACED, replace: "s.slice(from, to).replace(/_/, ' ')" },
    { name: 'the underscore is removed, not replaced', find: SPACED, replace: "s.slice(from, to).replace(/_/g, '')" },
    // ---- which bracket groups are a utility's value
    { name: 'every bracket group is a value: a selector, a link and an index are spaced too', find: VALUE, replace: 'value: true' },
    { name: 'a group right after a "-" is not a value', find: VALUE, replace: VALUE.replace("prev === '-' || ", '') },
    { name: 'a group that opens with a property is not a value', find: VALUE, replace: "value: prev === '-'" },
    { name: 'a group that opens with a property is a value wherever it stands', find: VALUE, replace: "value: prev === '-' || ARBITRARY_PROPERTY.test(s.slice(i + 1, i + 66))" },
    { name: 'a property group after a variant is not a value', find: VALUE, replace: VALUE.replace('`:]/', '`]/') },
    { name: 'a custom property is not a property', find: 'const ARBITRARY_PROPERTY = /^-{0,2}[a-zA-Z]', replace: 'const ARBITRARY_PROPERTY = /^[a-zA-Z]' },
    // ---- where a value ends
    { name: 'a value ends at the first closing bracket', find: '      if (o?.value) spans.push([o.at, i]);\n', replace: '      if (o?.value) spans.push([o.at, i]);\n      open.length = 0;\n' },
    { name: 'a value runs on through whitespace', find: RESET, replace: '    }\n' },
    { name: 'a quote ends a value', find: RESET, replace: '    } else if (c === 32 || (c >= 9 && c <= 13) || c === 34 || c === 39) open.length = 0;\n' },
    // ---- a class binding in a page
    { name: 'only the class attribute of a page is read, none of its bindings', find: CLASSES, replace: "const CLASS_ATTRS = new Set(['class']);" },
    { name: 'the short bind is not a class binding', find: CLASSES, replace: CLASSES.replace(" ':class',", '') },
    { name: 'the long bind is not a class binding', find: CLASSES, replace: CLASSES.replace(" 'v-bind:class',", '') },
    { name: 'the x-bind is not a class binding', find: CLASSES, replace: CLASSES.replace(" 'x-bind:class',", '') },
    { name: 'a class list is not a class binding', find: CLASSES, replace: CLASSES.replace(" 'class:list',", '') },
    { name: 'a className in a page is not read', find: CLASSES, replace: CLASSES.replace(", 'classname'", '') },
    { name: 'a data attribute that ends in class is read as one', find: CLASSES, replace: CLASSES.replace("'classname'", "'classname', 'data-class'") },
    { name: 'a binding whose whole value is a colour name is a paint', find: "a.name !== 'style' && !CLASS_ATTRS.has(a.name) && NAMED_COLOURS", replace: "a.name !== 'style' && a.name !== 'class' && NAMED_COLOURS" },
    // ---- the scanners read the spaced text
    { name: 'the hex scanner reads the text as written', find: 'for (const h of scanHexHits(spaced)) {', replace: 'for (const h of scanHexHits(buf)) {' },
    { name: 'the rgb and hsl scanner reads the text as written', find: 'for (const h of scanColorFunctionHits(spaced, buf)) {', replace: 'for (const h of scanColorFunctionHits(buf, buf)) {' },
    { name: 'the modern colour scanner reads the text as written', find: "? blankAtRuleConditions(spaced) : spaced, buf)) {", replace: '? blankAtRuleConditions(buf) : buf, buf)) {' },
    { name: 'a stylesheet is read as written while markup and script are not', find: "? blankAtRuleConditions(spaced) : spaced, buf)) {", replace: '? blankAtRuleConditions(buf) : spaced, buf)) {' },
    { name: 'an rgb or hsl finding quotes the rewritten text', find: "if (hex) hits.push({ index: m.index, raw: shown.slice(m.index, m.index + m[0].length).replace(/\\s+/g, ' '), hex });", replace: "if (hex) hits.push({ index: m.index, raw: m[0].replace(/\\s+/g, ' '), hex });" },
    { name: 'a modern colour finding quotes the rewritten text', find: "hits.push({ index: m.index, raw: shown.slice(m.index, m.index + m[0].length).replace(/\\s+/g, ' ') });", replace: "hits.push({ index: m.index, raw: m[0].replace(/\\s+/g, ' ') });" },
  ],
};
