// Planted breaks for picture fit, inside the pictures gate of `motion.mjs check` (the picture recorder, its judge
// and its verdict).
//   node scripts/mutation-run.mjs fixtures/motion/picture-fit.mutations.mjs
// The suite named below must fail for every one. A break that no longer applies fails the run.
export default {
  "target": "scripts/continuity-core.mjs",
  "copy": [
    "scripts/continuity-core.mjs",
    "fixtures/motion/picture-fit.test.mjs"
  ],
  "test": [
    "node",
    "--test",
    "fixtures/motion/picture-fit.test.mjs"
  ],
  "mutations": [
    {
      "name": "numbers: the shape tolerance widened tenfold",
      "find": "export const ASPECT_TOLERANCE = 0.03;",
      "replace": "export const ASPECT_TOLERANCE = 0.3;"
    },
    {
      "name": "numbers: the soft factor raised",
      "find": "export const SOFT_SCALE = 1.5;",
      "replace": "export const SOFT_SCALE = 2;"
    },
    {
      "name": "shape: measured one way only",
      "find": "Math.max(natural, box) / Math.min(natural, box) - 1;",
      "replace": "box / natural - 1;"
    },
    {
      "name": "stretched: a vector picture judged",
      "find": "p.fit === 'fill' && !p.vector",
      "replace": "p.fit === 'fill'"
    },
    {
      "name": "cropped: contain reported as a crop",
      "find": "if (off > ASPECT_TOLERANCE + eps && p.fit === 'cover') {",
      "replace": "if (off > ASPECT_TOLERANCE + eps && p.fit !== 'fill') {"
    },
    {
      "name": "cropped: a crop declared at one rest hides an undeclared one at another",
      "find": "      else if (off > (rec.cropped?.off ?? 0)) rec.cropped = one;",
      "replace": "      else if (!rec.declared && off > (rec.cropped?.off ?? 0)) rec.cropped = one;"
    },
    {
      "name": "cropped: declared crops not counted",
      "find": "    if (rec.declared) declared++;\n",
      "replace": ""
    },
    {
      "name": "cropped: the wrong side named",
      "find": "const side = p.sx > p.sy ? 'height' : 'width';",
      "replace": "const side = p.sx < p.sy ? 'height' : 'width';"
    },
    {
      "name": "scale: cover drawn at the smaller ratio",
      "find": "Math.min(1, sx, sy) : Math.max(sx, sy);",
      "replace": "Math.min(1, sx, sy) : Math.min(sx, sy);"
    },
    {
      "name": "scale: contain drawn at the larger ratio",
      "find": "p.fit === 'contain' ? Math.min(sx, sy)",
      "replace": "p.fit === 'contain' ? Math.max(sx, sy)"
    },
    {
      "name": "scale: none scaled to the box",
      "find": "p.fit === 'none' ? 1 :",
      "replace": "p.fit === 'none' ? Math.max(sx, sy) :"
    },
    {
      "name": "scale: scale-down scales up",
      "find": "Math.min(1, sx, sy)",
      "replace": "Math.min(sx, sy)"
    },
    {
      "name": "soft: enlargement by a transform ignored",
      "find": "scale: fitScale * (p.k ?? 1) };",
      "replace": "scale: fitScale };"
    },
    {
      "name": "soft: exactly the factor is soft",
      "find": "if (one.scale > SOFT_SCALE + eps && !p.vector",
      "replace": "if (one.scale >= SOFT_SCALE && !p.vector"
    },
    {
      "name": "soft: a vector picture judged",
      "find": "if (one.scale > SOFT_SCALE + eps && !p.vector &&",
      "replace": "if (one.scale > SOFT_SCALE + eps &&"
    },
    {
      "name": "judge: the last sighting of a picture replaces the earlier ones",
      "find": "let rec = seen.get(p.id);",
      "replace": "let rec = seen.get(p);"
    },
    {
      "name": "judge: a picture with no size measured",
      "find": "    if (!(p.natW > 0 && p.natH > 0 && p.boxW > 0 && p.boxH > 0)) continue;\n",
      "replace": ""
    },
    {
      "name": "recorder: padding and border counted into the box",
      "find": "if (cs.boxSizing === 'border-box') {",
      "replace": "if (false) {"
    },
    {
      "name": "recorder: sizes rounded to whole pixels",
      "find": "let boxW = px(cs.width), boxH = px(cs.height);",
      "replace": "let boxW = el.clientWidth, boxH = el.clientHeight;"
    },
    {
      "name": "recorder: a canvas measured by its box, not its pixels",
      "find": ": [el.width, el.height];",
      "replace": ": [el.clientWidth, el.clientHeight];"
    },
    {
      "name": "recorder: only the picture's own transform read",
      "find": "for (let n = el; n; n = n.parentElement) {\n      const s = n === el ? cs : getComputedStyle(n);",
      "replace": "for (let n = el; n; n = null) {\n      const s = n === el ? cs : getComputedStyle(n);"
    },
    {
      "name": "recorder: a vector source not marked",
      "find": "vector: /^data:image\\/svg/i.test(src) || ",
      "replace": "vector: "
    },
    {
      "name": "recorder: a picture that is not laid out recorded",
      "find": "    if (!el.checkVisibility({ visibilityProperty: true })) continue;\n",
      "replace": ""
    },
    {
      "name": "recorder: a picture gets a new id on every call",
      "find": "out.push({ id: ids.get(el), what,",
      "replace": "out.push({ id: counter.n++, what,"
    },
    {
      "name": "stretched: no tolerance",
      "find": "if (worst > ASPECT_TOLERANCE + eps && worst >",
      "replace": "if (worst > 0 && worst >"
    },
    {
      "name": "stretched: exactly the tolerance is stretched",
      "find": "if (worst > ASPECT_TOLERANCE + eps && worst >",
      "replace": "if (worst >= ASPECT_TOLERANCE - eps && worst >"
    },
    {
      "name": "stretched: data-crop excuses it",
      "find": "const byFit = p.fit === 'fill' && !p.vector ? off : 0",
      "replace": "const byFit = p.fit === 'fill' && !p.vector && !p.crop ? off : 0"
    },
    {
      "name": "stretched: a squash by a transform not judged",
      "find": "bySquash = p.squash ?? 0;",
      "replace": "bySquash = 0;"
    },
    {
      "name": "stretched: a squash excused for a vector",
      "find": "bySquash = p.squash ?? 0;",
      "replace": "bySquash = p.vector ? 0 : p.squash ?? 0;"
    },
    {
      "name": "stretched: a squash and a box of another shape reported as the milder one",
      "find": "by: byFit >= bySquash ? 'fit' : 'transform' };",
      "replace": "by: byFit >= bySquash ? 'transform' : 'fit' };"
    },
    {
      "name": "cropped: exactly the tolerance is cropped",
      "find": "if (off > ASPECT_TOLERANCE + eps && p.fit === 'cover') {",
      "replace": "if (off >= ASPECT_TOLERANCE - eps && p.fit === 'cover') {"
    },
    {
      "name": "cropped: a declared crop reported",
      "find": "if (p.crop) rec.declared = true;",
      "replace": "if (false) rec.declared = true;"
    },
    {
      "name": "cropped: the pixels cut taken from the transformed scale",
      "find": "/ p.fitScale;\n      cropped.push(",
      "replace": "/ p.scale;\n      cropped.push("
    },
    {
      "name": "cropped: the share in the data is of the box",
      "find": "cutPct: Math.round((cutPx / own) * 100),",
      "replace": "cutPct: Math.round((cutPx / (side === 'height' ? p.boxH : p.boxW)) * 100),"
    },
    {
      "name": "soft: the mildest sighting is the one reported",
      "find": "one.scale > (rec.soft?.scale ?? 0)) rec.soft = one;",
      "replace": "one.scale < (rec.soft?.scale ?? Infinity)) rec.soft = one;"
    },
    {
      "name": "plain: a one-pixel source judged",
      "find": "    if (Math.min(p.natW, p.natH) <= TINY_SOURCE) { rec.plain = true; continue; }\n",
      "replace": ""
    },
    {
      "name": "plain: the threshold raised to five pixels",
      "find": "export const TINY_SOURCE = 4;",
      "replace": "export const TINY_SOURCE = 5;"
    },
    {
      "name": "plain: the threshold lowered to three pixels",
      "find": "export const TINY_SOURCE = 4;",
      "replace": "export const TINY_SOURCE = 3;"
    },
    {
      "name": "plain: a thin strip judged by its long side",
      "find": "if (Math.min(p.natW, p.natH) <= TINY_SOURCE)",
      "replace": "if (Math.max(p.natW, p.natH) <= TINY_SOURCE)"
    },
    {
      "name": "plain: plain sources not counted",
      "find": "    if (rec.plain) plain++;\n",
      "replace": ""
    },
    {
      "name": "recorder: object-fit not read",
      "find": "fit: cs.objectFit, k:",
      "replace": "fit: 'fill', k:"
    },
    {
      "name": "recorder: a transform ignored",
      "find": "if (m.is2D) apply(m.a, m.b, m.c, m.d); else depth = true;",
      "replace": "if (!m.is2D) depth = true;"
    },
    {
      "name": "recorder: a turn in depth read as a squash",
      "find": "if (m.is2D) apply(m.a, m.b, m.c, m.d); else depth = true;",
      "replace": "apply(m.a, m.b, m.c, m.d);"
    },
    {
      "name": "recorder: a turn in depth not marked",
      "find": "if (m.is2D) apply(m.a, m.b, m.c, m.d); else depth = true;",
      "replace": "if (m.is2D) apply(m.a, m.b, m.c, m.d);"
    },
    {
      "name": "recorder: the scale property ignored",
      "find": "apply(sx, 0, 0, sy); }",
      "replace": "}"
    },
    {
      "name": "recorder: a scale with one value read as one axis",
      "find": "const [sx, sy = sx] = s.scale",
      "replace": "const [sx, sy = 1] = s.scale"
    },
    {
      "name": "recorder: zoom ignored",
      "find": "k: (el.currentCSSZoom ?? 1) * most,",
      "replace": "k: most,"
    },
    {
      "name": "recorder: soft judged by the axis enlarged least",
      "find": "k: (el.currentCSSZoom ?? 1) * most,",
      "replace": "k: (el.currentCSSZoom ?? 1) * least,"
    },
    {
      "name": "recorder: a squash not read",
      "find": "squash: least > 0 ? most / least - 1 : 0, depth,",
      "replace": "squash: 0, depth,"
    },
    {
      "name": "recorder: a turn in the plane read as a squash",
      "find": "const most = Math.sqrt((sum + root) / 2), least = Math.sqrt(Math.max(0, (sum - root) / 2));",
      "replace": "const most = Math.max(Math.abs(a), Math.abs(d)), least = Math.min(Math.abs(a), Math.abs(d));"
    },
    {
      "name": "recorder: a crop declared with data-bleed",
      "find": "crop: el.dataset.crop !== undefined });",
      "replace": "crop: el.dataset.bleed !== undefined });"
    },
    {
      "name": "recorder: a crop declared on an ancestor",
      "find": "crop: el.dataset.crop !== undefined });",
      "replace": "crop: Boolean(el.closest('[data-crop]')) });"
    },
    {
      "name": "recorder: a video recorded",
      "find": "document.querySelectorAll('img, canvas')) {",
      "replace": "document.querySelectorAll('img, video, canvas')) {"
    },
    {
      "name": "recorder: a picture under visibility: hidden recorded",
      "find": "if (!el.checkVisibility({ visibilityProperty: true })) continue;\n    const tag",
      "replace": "if (!el.checkVisibility()) continue;\n    const tag"
    },
    {
      "name": "recorder: a vector source with a query string read as a bitmap",
      "find": "/\\.svg$/i.test(src.split(/[?#]/)[0])",
      "replace": "/\\.svg$/i.test(src)"
    },
    {
      "name": "verdict: a stretched picture only warns",
      "find": "result: missing.length || fit.stretched.length ? 'FAIL' : fit.cropped.length || fit.soft.length ? 'WARN' : 'pass'",
      "replace": "result: missing.length ? 'FAIL' : fit.stretched.length || fit.cropped.length || fit.soft.length ? 'WARN' : 'pass'"
    },
    {
      "name": "verdict: a cropped picture passes",
      "find": "fit.cropped.length || fit.soft.length ? 'WARN' : 'pass', detail",
      "replace": "fit.soft.length ? 'WARN' : 'pass', detail"
    },
    {
      "name": "verdict: a soft picture passes",
      "find": "fit.cropped.length || fit.soft.length ? 'WARN' : 'pass', detail",
      "replace": "fit.cropped.length ? 'WARN' : 'pass', detail"
    },
    {
      "name": "verdict: a picture that did not decode passes",
      "find": "result: missing.length || fit.stretched.length ? 'FAIL'",
      "replace": "result: fit.stretched.length ? 'FAIL'"
    },
    {
      "name": "verdict: a fit that was not measured passes",
      "find": "if (!fit) return { result: missing.length ? 'FAIL' : 'SKIP',",
      "replace": "if (!fit) return { result: missing.length ? 'FAIL' : 'pass',"
    },
    {
      "name": "verdict: a missing picture is a skip when the fit was not measured",
      "find": "if (!fit) return { result: missing.length ? 'FAIL' : 'SKIP',",
      "replace": "if (!fit) return { result: 'SKIP',"
    },
    {
      "name": "verdict: why the fit was not measured is not said",
      "find": "· fit not measured: ${why}` };",
      "replace": "` };"
    },
    {
      "name": "verdict: a video is not said",
      "find": "videos > 0 && `${videos} <video> element(s): not measured`,",
      "replace": "false,"
    },
    {
      "name": "verdict: a plain source is not said",
      "find": "fit.plain && `${fit.plain} picture(s) of ${TINY_SOURCE} px or less a side: not judged`,",
      "replace": "false,"
    },
    {
      "name": "verdict: a declared crop is not said",
      "find": "fit.declared && `${fit.declared} crop(s) declared with data-crop`,",
      "replace": "false,"
    },
    {
      "name": "verdict: a picture at no rest pose is not said",
      "find": "unseen > 0 && `${unseen} picture element(s) on screen at no rest pose: not measured`,",
      "replace": "false,"
    },
    {
      "name": "verdict: nothing measured said as measured",
      "find": "!found && (fit.measured\n",
      "replace": "!found && (true\n"
    },
    {
      "name": "verdict: what the gate cannot see is left off the line",
      "find": "detail: `${parts.join(' · ')} (limit: ${PICTURES_LIMIT})` };",
      "replace": "detail: `${parts.join(' · ')}` };"
    },
    {
      "name": "verdict: the limit sentence forgets the transform in depth",
      "find": "a transform in depth, a <video>, a CSS background image",
      "replace": "a <video>, a CSS background image"
    },
    {
      "name": "depth: a picture under a transform in depth is not counted",
      "find": "    if (p.depth) rec.depth = true;\n",
      "replace": ""
    },
    {
      "name": "depth: the count is left off the line",
      "find": "    fit.depth && `${fit.depth} picture(s) under a transform in depth: the fit is judged, the transform in depth is not read`,\n",
      "replace": ""
    },
    {
      "name": "plain: a tiny source is counted as measured",
      "find": "measured: seen.size - plain,",
      "replace": "measured: seen.size,"
    },
    {
      "name": "plain: only tiny sources on screen reads as no picture on screen",
      "find": "      : !fit.plain && `no <img> or <canvas> on screen",
      "replace": "      : `no <img> or <canvas> on screen"
    },
    {
      "name": "depth: the mark is what the last rest pose showed, not any of them",
      "find": "    if (p.depth) rec.depth = true;\n",
      "replace": "    rec.depth = Boolean(p.depth);\n"
    }
  ]
};
