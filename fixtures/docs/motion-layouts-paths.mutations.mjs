// Planted breaks for fixtures/docs/doc-claims.test.mjs, in the scaffold's note on motion layouts:
// what a piece links from its own folder is held to the engine's runtime it is a link to.
//   node scripts/mutation-run.mjs fixtures/docs/motion-layouts-paths.mutations.mjs
import readme from './readme.mutations.mjs';

export default {
  target: 'skill-scaffold/capture/templates/motion/MOTION-LAYOUTS.md',
  copy: readme.copy,
  test: readme.test,
  mutations: [
    { name: 'a kit file by a name that is not its file', find: '`../../kit/film.css`', replace: '`../../kit/flim.css`' },
    { name: 'a kit file the runtime does not have', find: '`../../kit/deck.js`', replace: '`../../kit/slides.js`' },
    { name: 'the kit named one folder too shallow', find: '`../../kit/film.js`', replace: '`../kit/film.js`' },
  ],
};
