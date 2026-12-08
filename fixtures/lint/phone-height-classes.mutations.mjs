// Planted breaks for the phone-runnable rule that reads a height of 100vh from a utility class
// (the "100vh class" cases of fixtures/lint/phone-runnable.test.mjs). Some make the rule miss the
// class, some make it cry wolf on a fallback pair, another height or a class the page defines.
//   node scripts/mutation-run.mjs fixtures/lint/phone-height-classes.mutations.mjs
const NAME = "const m = /^(h|min-h|max-h)-(screen|[ds]vh|\\[.*\\])$/.exec(spaceArbitraryValues(name).replace(/^(?:(?:[^:[\\]]|\\[[^\\]]*\\])*:)*/, '').replace(/^!|!$/g, ''));";
const KIND = "dynamic: /^[ds]vh$|\\d[ds]vh\\b/i.test(m[2]), full: m[2] === 'screen' || /(?<![\\w.])100vh\\b/i.test(m[2]) }] : [];";
const KEEP = 'return sized.filter((c) => c.full && !sized.some((o) => o.dynamic && o.prop === c.prop) && !ownClass(c)).map((c) => ({ t, c }));';
const OWNED = "owned.set(name, rules.some((r) => r.decls.some((d) => d.prop === height) && selector.test(r.selector.replace(/\\\\/g, ''))));";

export default {
  target: 'scripts/adherence-lint.mjs',
  copy: ['scripts', 'fixtures/lint', 'design-lock.schema.json'],
  test: ['node', '--test', 'fixtures/lint/phone-runnable.test.mjs'],
  mutations: [
    // ---- the rule is not applied
    { name: 'the class rule reports nothing', find: '    if (fullVhClasses.length) {\n', replace: '    if (false) {\n' },
    // ---- which classes are read
    { name: 'only the height class is read, not min-height and max-height', find: NAME, replace: NAME.replace('(h|min-h|max-h)', '(h)') },
    { name: 'the named screen height is not read', find: NAME, replace: NAME.replace('(screen|[ds]vh|', '([ds]vh|') },
    { name: 'an arbitrary value is not read', find: NAME, replace: NAME.replace('|\\[.*\\])$/', ')$/') },
    { name: 'an underscore in an arbitrary value is not a space', find: NAME, replace: NAME.replace('spaceArbitraryValues(name)', 'name') },
    { name: 'a variant in front hides the class', find: NAME, replace: NAME.replace(".replace(/^(?:(?:[^:[\\]]|\\[[^\\]]*\\])*:)*/, '')", '') },
    { name: 'a variant that holds a colon in brackets hides the class', find: NAME, replace: NAME.replace('.replace(/^(?:(?:[^:[\\]]|\\[[^\\]]*\\])*:)*/', '.replace(/^(?:[^:[\\]]*:)*/') },
    { name: 'an important mark hides the class', find: NAME, replace: NAME.replace(".replace(/^!|!$/g, '')", '') },
    { name: 'only a leading important mark is read', find: NAME, replace: NAME.replace('/^!|!$/g', '/^!/') },
    { name: 'the class name is matched anywhere in a longer one', find: NAME, replace: NAME.replace('|\\[.*\\])$/', '|\\[.*\\])/') },
    { name: 'a width class is read as a height', find: NAME, replace: NAME.replace('(h|min-h|max-h)', '(h|w|min-h|max-h)') },
    // ---- which values are the full static height
    { name: 'every arbitrary height is called 100vh', find: KIND, replace: KIND.replace("|| /(?<![\\w.])100vh\\b/i.test(m[2])", "|| m[2].startsWith('[')") },
    { name: 'any number that ends in 100vh counts', find: KIND, replace: KIND.replace('/(?<![\\w.])100vh\\b/i', '/100vh\\b/i') },
    { name: 'the arbitrary value is matched in lower case only', find: KIND, replace: KIND.replace('/(?<![\\w.])100vh\\b/i', '/(?<![\\w.])100vh\\b/') },
    // ---- the fallback pair
    { name: 'a dvh class beside it does not excuse it', find: KEEP, replace: KEEP.replace(' && !sized.some((o) => o.dynamic && o.prop === c.prop)', '') },
    { name: 'a dvh class for any property excuses it', find: KEEP, replace: KEEP.replace('o.dynamic && o.prop === c.prop', 'o.dynamic') },
    { name: 'any other height class on the element excuses it', find: KEEP, replace: KEEP.replace('o.dynamic && o.prop === c.prop', 'o !== c && o.prop === c.prop') },
    { name: 'the named dvh and svh classes are not dynamic heights', find: KIND, replace: KIND.replace('/^[ds]vh$|\\d[ds]vh\\b/i', '/\\d[ds]vh\\b/i') },
    { name: 'an arbitrary dvh or svh value is not a dynamic height', find: KIND, replace: KIND.replace('/^[ds]vh$|\\d[ds]vh\\b/i', '/^[ds]vh$/i') },
    { name: 'only dvh is a dynamic height, not svh', find: KIND, replace: KIND.replace('/^[ds]vh$|\\d[ds]vh\\b/i', '/^dvh$|\\ddvh\\b/i') },
    { name: 'a dvh class anywhere on the page excuses every element', find: '      const sized = heightClasses(t);\n', replace: '      const sized = tags.flatMap(heightClasses);\n' },
    // ---- a class the page defines
    { name: 'a class the page defines is reported a second time', find: KEEP, replace: KEEP.replace(' && !ownClass(c)', '') },
    { name: 'an escaped selector is not recognised as the class', find: OWNED, replace: OWNED.replace(".replace(/\\\\/g, '')", '') },
    { name: 'any rule that names the class excuses it, whatever the rule sets', find: OWNED, replace: OWNED.replace('r.decls.some((d) => d.prop === height) && ', '') },
    { name: 'a rule that sets any height property excuses the class', find: OWNED, replace: OWNED.replace('d.prop === height', "/height$/.test(d.prop)") },
    { name: 'a min-height class is looked up as a height rule', find: "        const height = prop.replace(/h$/, 'height');", replace: "        const height = 'height';" },
    { name: 'the page is asked again for every element, and the answer is thrown away', find: '      if (!owned.has(name)) {', replace: '      if (!owned.has(name) || rules.length > 4000) {' },
    { name: 'a rule for a longer class name defines the shorter one', find: '(name)}(?![\\\\w-])`)', replace: '(name)}`)' },
    // ---- what the finding says
    { name: 'the count is of elements named, always one', find: '      err(`${fullVhClasses.length} class(es) that set', replace: '      err(`1 class(es) that set' },
    { name: 'the finding is on the first line of the page', find: "        lineHtml(t.index), `replace it with", replace: "        lineHtml(0), `replace it with" },
    { name: 'the fix keeps the named screen height', find: "c.name.replace(/screen(?=!?$)/, '[100vh]').replace(", replace: 'c.name.replace(' },
    { name: 'the fix names dvh for the hero too', find: "(${inUnit('svh')} for a hero", replace: "(${inUnit('dvh')} for a hero" },
  ],
};
