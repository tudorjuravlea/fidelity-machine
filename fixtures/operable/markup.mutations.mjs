// Planted breaks for the operability audit's reading of the markup itself (hidden-shown,
// nested-control, live-in-control).
//   node scripts/mutation-run.mjs fixtures/operable/markup.mutations.mjs
// The suite named below must fail for every one. A break that no longer applies fails the run.
export default {
  "target": "scripts/operability-core.mjs",
  "copy": [
    "scripts",
    "fixtures/operable",
    "runtime/ui-sdk"
  ],
  "test": [
    "node",
    "--test",
    "fixtures/operable/markup.test.mjs"
  ],
  "mutations": [
    {
      "name": "markup: never read",
      "find": "    readMarkup(el);\n",
      "replace": ""
    },
    {
      "name": "markup: message areas never read",
      "find": "    readLive(el);\n",
      "replace": ""
    },
    {
      "name": "markup: what is not rendered is judged",
      "find": "    if (!rendered(el)) return;\n    if (el instanceof",
      "replace": "    if (el instanceof"
    },
    {
      "name": "hidden-shown: said of what is inside as well",
      "find": " && !el.parentElement.closest('[hidden]')",
      "replace": ""
    },
    {
      "name": "hidden-shown: a browser-search panel judged",
      "find": "el.hidden === true",
      "replace": "el.hasAttribute('hidden')"
    },
    {
      "name": "hidden-shown: level lowered to WARN",
      "find": "add('hidden-shown', 'ERROR',",
      "replace": "add('hidden-shown', 'WARN',"
    },
    {
      "name": "nested-control: one no key reaches judged",
      "find": "outer && tabbable(el) &&",
      "replace": "outer &&"
    },
    {
      "name": "nested-control: any role around it is a control",
      "find": "(plain(outer) || outer.matches('a[href], summary'))",
      "replace": "true"
    },
    {
      "name": "nested-control: links and summaries left out",
      "find": "(plain(outer) || outer.matches('a[href], summary'))",
      "replace": "plain(outer)"
    },
    {
      "name": "nested-control: a role on the outside not read",
      "find": "const outer = el.parentElement.closest('button, a[href], summary, [role]:not([role=\"link\"])');",
      "replace": "const outer = el.parentElement.closest('button, a[href], summary');"
    },
    {
      "name": "nested-control: every one an ERROR",
      "find": "add('nested-control', m.plain ? 'ERROR' : 'WARN',",
      "replace": "add('nested-control', 'ERROR',"
    },
    {
      "name": "nested-control: every one a WARN",
      "find": "add('nested-control', m.plain ? 'ERROR' : 'WARN',",
      "replace": "add('nested-control', 'WARN',"
    },
    {
      "name": "live-in-control: a message area anywhere judged",
      "find": "if (button && rendered(button))",
      "replace": "if (el.matches(LIVE))"
    },
    {
      "name": "live-in-control: level raised to ERROR",
      "find": "add('live-in-control', 'WARN',",
      "replace": "add('live-in-control', 'ERROR',"
    }
  ]
};
