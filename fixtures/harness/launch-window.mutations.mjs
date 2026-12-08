// Planted breaks for scripts/launch-core.mjs, held by the two scripts in a real browser: what the
// browser says of a window before it tells of the window, and of the parts a page takes from
// elsewhere, is what the helper's own tests assume.
//   node scripts/mutation-run.mjs fixtures/harness/launch-window.mutations.mjs
// The suite named below must fail for every one. A break that no longer applies fails the run.
export default {
  target: 'scripts/launch-core.mjs',
  copy: ['scripts', 'fixtures/harness', 'runtime/ui-sdk'],
  test: ['node', '--test', '--test-name-pattern=has not answered|takes a picture|the same page under', 'fixtures/harness/launch-cli.test.mjs'],
  mutations: [
    { name: 'window: no request is heard, so a window is judged only once its address has answered',
      find: "  context?.on('request', (request) => {", replace: "  context?.on('never', (request) => {" },
    { name: 'window: a request with no frame to give is passed over',
      find: 'if (frame === null) see(request.url(), null);', replace: 'if (frame === null) { /* wait for the window */ }' },
    { name: 'window: a picture, a script or a font from another address counts as the page going there',
      find: '      if (!request.isNavigationRequest()) return;\n', replace: '' },
  ],
};
