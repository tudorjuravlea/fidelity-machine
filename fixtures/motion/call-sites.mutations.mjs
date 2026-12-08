// Planted breaks for where `motion.mjs check` calls the reading-time and picture-fit judges, and for the
// self-test's pinned gates.
//   node scripts/mutation-run.mjs fixtures/motion/call-sites.mutations.mjs
// The suite named below must fail for every one. A break that no longer applies fails the run.
export default {
  "target": "scripts/motion.mjs",
  "copy": [
    "scripts",
    "runtime",
    "fixtures/motion",
    "design-lock.schema.json",
    "package.json"
  ],
  "test": [
    "node",
    "--test",
    "fixtures/motion/call-sites.test.mjs"
  ],
  "mutations": [
    {
      "name": "determinism: the rest poses are drawn before it",
      "find": "      picturesDue = true;   // its line is written after the layout gate: nothing may be drawn before determinism\n",
      "replace": "      picturesDue = true;\n      for (const [draw] of restPoses()) await draw();\n"
    },
    {
      "name": "pictures: not recorded at the rest poses",
      "find": "for (const p of await S.page.evaluate(recordPictures)) pictures.push(",
      "replace": "for (const p of await S.page.evaluate(recordPictures)) [].push("
    },
    {
      "name": "pictures: only the first rest pose is drawn",
      "find": "    const rests = restPoses();\n    for (const [draw, where] of rests) {\n      await draw();\n      for (const p of await S.page.evaluate(() => window.__motion.audit()))",
      "replace": "    const rests = restPoses();\n    for (const [draw, where] of rests.slice(0, 1)) {\n      await draw();\n      for (const p of await S.page.evaluate(() => window.__motion.audit()))"
    },
    {
      "name": "pictures: the rest pose is not drawn before it is measured",
      "find": "      await draw();\n      for (const p of await S.page.evaluate(() => window.__motion.audit()))",
      "replace": "      for (const p of await S.page.evaluate(() => window.__motion.audit()))"
    },
    {
      "name": "pictures: the list of pictures that did not decode is not handed on",
      "find": "picturesVerdict({ missing, fit, why: halted, rests, unseen, videos });",
      "replace": "picturesVerdict({ missing: [], fit, why: halted, rests, unseen, videos });"
    },
    {
      "name": "pictures: the recording is not judged",
      "find": "fit = judgePictures(pictures);",
      "replace": "fit = judgePictures([]);"
    },
    {
      "name": "pictures: the verdict is not the gate's result",
      "find": "gate('pictures', v.result, v.detail,",
      "replace": "gate('pictures', 'pass', v.detail,"
    },
    {
      "name": "pictures: the line is never written",
      "find": "    if (picturesDue) await picturesGate();\n",
      "replace": ""
    },
    {
      "name": "reading-time: every other frame is read",
      "find": "const stride = Math.max(1, Math.ceil(meta.frames / cap));",
      "replace": "const stride = 2;"
    },
    {
      "name": "reading-time: the cap is a tenth of what it says",
      "find": "const READING_MAX_SAMPLES = 3600;",
      "replace": "const READING_MAX_SAMPLES = 360;"
    },
    {
      "name": "reading-time: the text is read on the first frame only",
      "find": "frames.push({ t: n / meta.fps, scene, items: await S.page.evaluate(recordText) });",
      "replace": "frames.push({ t: n / meta.fps, scene, items: n ? [] : await S.page.evaluate(recordText) });"
    },
    {
      "name": "reading-time: the frame is not drawn before its text is read",
      "find": "      const scene = await drawFrame(S.page, n);\n      frames.push({ t: n / meta.fps,",
      "replace": "      const scene = 'open';\n      frames.push({ t: n / meta.fps,"
    },
    {
      "name": "reading-time: the frame rate is not handed on",
      "find": "analyseReading(frames, { fps: meta.fps, stride });",
      "replace": "analyseReading(frames, { stride });"
    },
    {
      "name": "reading-time: the frame rate is doubled",
      "find": "analyseReading(frames, { fps: meta.fps, stride });",
      "replace": "analyseReading(frames, { fps: meta.fps * 2, stride });"
    },
    {
      "name": "reading-time: the verdict is not the gate's result",
      "find": "gate('reading-time', v.result, `${v.detail}${via}",
      "replace": "gate('reading-time', 'pass', `${v.detail}${via}"
    },
    {
      "name": "reading-time: a deck is judged as a film",
      "find": "if (kind !== 'film') { const v = readingVerdict(kind);",
      "replace": "if (kind === 'never') { const v = readingVerdict(kind);"
    },
    {
      "name": "reading-time: the limit is left off the line",
      "find": "`${v.detail}${via} (limit: ${READING_LIMIT})`,",
      "replace": "v.detail,"
    },
    {
      "name": "self-test: a pinned gate is not held",
      "find": "if (gates[g] !== want) row.reasons.push(`${g} was ${gates[g] ?? 'absent'}, pinned to ${want}`);",
      "replace": "if (false) row.reasons.push(`${g} was ${gates[g] ?? 'absent'}, pinned to ${want}`);"
    },
    {
      "name": "self-test: any word is a pin",
      "find": "!Object.values(pins).every((r) => ['pass', 'FAIL', 'WARN', 'SKIP'].includes(r))",
      "replace": "!Object.values(pins).every((r) => true)"
    },
    {
      "name": "pictures: the fit is judged though the rest poses could not be drawn",
      "find": "    if (!halted) {\n      fit = judgePictures(pictures);",
      "replace": "    if (true) {\n      fit = judgePictures(pictures);"
    },
    {
      "name": "pictures: why the fit was not measured is not handed on",
      "find": "picturesVerdict({ missing, fit, why: halted, rests, unseen, videos });",
      "replace": "picturesVerdict({ missing, fit, why: 'x', rests, unseen, videos });"
    },
    {
      "name": "pictures: those on screen at no rest pose are not counted",
      "find": "unseen = on.pictures - new Set(pictures.map((p) => p.id)).size;",
      "replace": "unseen = 0;"
    },
    {
      "name": "pictures: videos are not counted",
      "find": "videos = on.videos;",
      "replace": "videos = 0;"
    },
    {
      "name": "pictures: the count of tiny sources is left out of the data",
      "find": "plain: fit?.plain ?? null,",
      "replace": "plain: null,"
    },
    {
      "name": "pictures: the count under a transform in depth is left out of the data",
      "find": "depth: fit?.depth ?? null,",
      "replace": "depth: null,"
    },
    {
      "name": "pictures: the limit is left out of the data",
      "find": "tinySource: TINY_SOURCE, limit: PICTURES_LIMIT });",
      "replace": "tinySource: TINY_SOURCE });"
    },
    {
      "name": "reading-time: the stride is not handed to the judge",
      "find": "analyseReading(frames, { fps: meta.fps, stride });",
      "replace": "analyseReading(frames, { fps: meta.fps, stride: 1 });"
    },
    {
      "name": "reading-time: the film is sampled and the line does not say so (the cap seam is not named)",
      "find": "${v.detail}${via} (limit: ${READING_LIMIT})",
      "replace": "${v.detail} (limit: ${READING_LIMIT})"
    },
    {
      "name": "reading-time: the texts that were not judged are left out of the data",
      "find": "short: r.short, unjudged: r.unjudged, limit: READING_LIMIT });",
      "replace": "short: r.short, unjudged: [], limit: READING_LIMIT });"
    },
    {
      "name": "reading-time: the values counted through are left out of the data",
      "find": "counting: r.counting,",
      "replace": "counting: 0,"
    },
    {
      "name": "reading-time: the limit sentence forgets the form field and the shadow tree",
      "find": "in a form field or a shadow tree, ",
      "replace": ""
    },
    {
      "name": "reading-time: the cap seam takes a fraction",
      "find": "cap = Number.isInteger(seam) && seam > 0 ? seam",
      "replace": "cap = seam > 0 ? seam"
    }
  ]
};
