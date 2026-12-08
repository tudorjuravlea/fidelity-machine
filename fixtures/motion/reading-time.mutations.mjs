// Planted breaks for the reading-time gate of `motion.mjs check` (the text recorder, its analysis and its verdict).
//   node scripts/mutation-run.mjs fixtures/motion/reading-time.mutations.mjs
// The suite named below must fail for every one. A break that no longer applies fails the run.
export default {
  "target": "scripts/continuity-core.mjs",
  "copy": [
    "scripts/continuity-core.mjs",
    "fixtures/motion/reading-time.test.mjs"
  ],
  "test": [
    "node",
    "--test",
    "fixtures/motion/reading-time.test.mjs"
  ],
  "mutations": [
    {
      "name": "rule: a word costs less than the reference says",
      "find": "export const SECONDS_PER_WORD = 0.3;",
      "replace": "export const SECONDS_PER_WORD = 0.2;"
    },
    {
      "name": "rule: exactly enough time is short",
      "find": "if (shownS - loose + eps >= needS) continue;",
      "replace": "if (shownS - loose > needS) continue;"
    },
    {
      "name": "shown: a text that reads as gone is on screen",
      "find": "const TEXT_PRESENT = 0.05;",
      "replace": "const TEXT_PRESENT = 0;"
    },
    {
      "name": "shown: the opacity floor not applied to the recording",
      "find": "f.items.filter((i) => i[A] >= TEXT_PRESENT).map(",
      "replace": "f.items.map("
    },
    {
      "name": "shown: a slide counts as rest",
      "find": "const REST_PX_PER_S = 30;",
      "replace": "const REST_PX_PER_S = 3000;"
    },
    {
      "name": "shown: a slow drift stops the count",
      "find": "const REST_PX_PER_S = 30;",
      "replace": "const REST_PX_PER_S = 3;"
    },
    {
      "name": "shown: a fade counts as rest",
      "find": "const REST_OPACITY_PER_S = 0.3;",
      "replace": "const REST_OPACITY_PER_S = 30;"
    },
    {
      "name": "shown: opacity left out of stillness",
      "find": "\n    && Math.abs(a[A] - b[A]) <= REST_OPACITY_PER_S * dt + eps",
      "replace": ""
    },
    {
      "name": "shown: size left out of stillness",
      "find": "&& [X, Y, WIDTH, HEIGHT].every((k) => Math.abs(a[k] - b[k]) <= REST_PX_PER_S",
      "replace": "&& [X, Y].every((k) => Math.abs(a[k] - b[k]) <= REST_PX_PER_S"
    },
    {
      "name": "shown: only the sample after an interval at rest counts",
      "find": "if (still(before, it) || still(it, after)) rec.rested.add(k);",
      "replace": "if (still(before, it)) rec.rested.add(k);"
    },
    {
      "name": "shown: a sample must be still on both sides",
      "find": "if (still(before, it) || still(it, after)) rec.rested.add(k);",
      "replace": "if (still(before, it) && still(it, after)) rec.rested.add(k);"
    },
    {
      "name": "shown: another text beside it counts as the same text at rest",
      "find": "!a[CUT] && !b[CUT] && a[TEXT] === b[TEXT]\n",
      "replace": "!a[CUT] && !b[CUT]\n"
    },
    {
      "name": "shown: a stride counted as one frame",
      "find": "const dt = stride / fps, eps = 1e-9;",
      "replace": "const dt = 1 / fps, eps = 1e-9;"
    },
    {
      "name": "shown: a cut text counted as whole",
      "find": "if (it[TEXT] !== text || it[CUT]) continue;",
      "replace": "if (it[TEXT] !== text) continue;"
    },
    {
      "name": "text: a counter judged by the value it starts on",
      "find": "const text = at[e].get(id)[TEXT], words = wordsOf(text);",
      "replace": "const text = at[s].get(id)[TEXT], words = wordsOf(text);"
    },
    {
      "name": "words: punctuation counted",
      "find": ".filter((w) => /[\\p{L}\\p{N}]/u.test(w)).length",
      "replace": ".filter(Boolean).length"
    },
    {
      "name": "words: parted by a plain space only",
      "find": "String(text ?? '').split(/\\s+/)",
      "replace": "String(text ?? '').split(' ')"
    },
    {
      "name": "words: a number is not a word",
      "find": "/[\\p{L}\\p{N}]/u",
      "replace": "/\\p{L}/u"
    },
    {
      "name": "unjudged: a text in transit through a window reported short",
      "find": "if (after && after[TEXT] === text && after[CUT] === 1) rec.transit++; else rec.counted++;",
      "replace": "rec.counted++;"
    },
    {
      "name": "unjudged: a text pushed off the frame excused as transit",
      "find": "after[CUT] === 1) rec.transit++",
      "replace": "after[CUT]) rec.transit++"
    },
    {
      "name": "unjudged: a short rest excused as never at rest",
      "find": "else if (!rec.rested.size && onScreenS + eps >= needS) unjudged.push(",
      "replace": "else if (onScreenS + eps >= needS) unjudged.push("
    },
    {
      "name": "unjudged: a flash excused as never at rest",
      "find": "else if (!rec.rested.size && onScreenS + eps >= needS) unjudged.push(",
      "replace": "else if (!rec.rested.size) unjudged.push("
    },
    {
      "name": "finding: the time it needs left out of the message",
      "find": "; reading it takes ${needS.toFixed(2)} s (${SECONDS_PER_WORD} s a word)",
      "replace": ""
    },
    {
      "name": "coverage: one sample is enough",
      "find": "const reasons = samples < 4 ?",
      "replace": "const reasons = samples < 1 ?"
    },
    {
      "name": "recorder: nothing is cut by the frame itself",
      "find": "let alpha = 1, cut = lines.every((r) => inside(r, frame)) ? 0 : 2;",
      "replace": "let alpha = 1, cut = 0;"
    },
    {
      "name": "recorder: a drawing read",
      "find": "'NOSCRIPT', 'svg']);",
      "replace": "'NOSCRIPT']);"
    },
    {
      "name": "recorder: hidden text read",
      "find": "    if (cs(p).visibility !== 'visible') continue;\n",
      "replace": ""
    },
    {
      "name": "recorder: opacity not multiplied down the tree",
      "find": "      alpha *= Number(s.opacity);\n      if (cut === 1",
      "replace": "      alpha = Number(s.opacity);\n      if (cut === 1"
    },
    {
      "name": "recorder: a block as visible as its brightest word",
      "find": "rec.alpha = Math.min(rec.alpha, alpha);",
      "replace": "rec.alpha = Math.max(rec.alpha, alpha);"
    },
    {
      "name": "recorder: glyphs past a tight line box read as cut",
      "find": "(r.top + r.bottom) / 2 >= box.top && (r.top + r.bottom) / 2 <= box.bottom;",
      "replace": "r.top >= box.top && r.bottom <= box.bottom;"
    },
    {
      "name": "recorder: every clipper is a window",
      "find": "cut = box.width >= W - 1 && box.height >= H - 1 ? 2 : 1;",
      "replace": "cut = 1;"
    },
    {
      "name": "recorder: no clipper is a window",
      "find": "cut = box.width >= W - 1 && box.height >= H - 1 ? 2 : 1;",
      "replace": "cut = 2;"
    },
    {
      "name": "recorder: a line break joins two words",
      "find": "if (n.tagName === 'BR' || !inline(n)) gap(n.parentElement);",
      "replace": "if (!inline(n)) gap(n.parentElement);"
    },
    {
      "name": "recorder: an inline-block word is its own block",
      "find": "return d.startsWith('inline') || d === 'contents';",
      "replace": "return d === 'inline' || d === 'contents';"
    },
    {
      "name": "recorder: an element gets a new id on every call",
      "find": "    out.push([ids.get(el), rec.parts",
      "replace": "    out.push([counter.n++, rec.parts"
    },
    {
      "name": "shown: a fade's speed not scaled by the stride",
      "find": "<= REST_OPACITY_PER_S * dt + eps",
      "replace": "<= REST_OPACITY_PER_S / fps + eps"
    },
    {
      "name": "shown: a cut sample beside it counts as rest",
      "find": "Boolean(a && b) && !a[CUT] && !b[CUT] && a[TEXT] === b[TEXT]",
      "replace": "Boolean(a && b) && a[TEXT] === b[TEXT]"
    },
    {
      "name": "text: captions swapped in one element read as one text",
      "find": "digitless(at[e + 1].get(id)[TEXT]) === digitless(at[s].get(id)[TEXT])",
      "replace": "true"
    },
    {
      "name": "text: every value of a counter is a text of its own",
      "find": "const digitless = (t) => t.replace(/\\d(?:[\\d.,]*\\d)?/g, '0');",
      "replace": "const digitless = (t) => t;"
    },
    {
      "name": "text: the values counted through are not counted",
      "find": "counting += values.size - 1;",
      "replace": "counting += 0;"
    },
    {
      "name": "sampling: the frame rate assumed",
      "find": "if (!(fps > 0)) throw new TypeError('analyseReading needs the frame rate (fps) the frames were drawn at');",
      "replace": "if (!(fps > 0)) fps = 30;"
    },
    {
      "name": "sampling: the stride assumed",
      "find": "if (!(stride >= 1)) throw new TypeError('analyseReading needs the stride the frames were sampled at');",
      "replace": "if (!(stride >= 1)) stride = 1;"
    },
    {
      "name": "sampling: a sample stands for a whole stride",
      "find": "sure += (j - i) * stride + 1;",
      "replace": "sure += (j - i + 1) * stride;"
    },
    {
      "name": "sampling: the most a run allows is what it proves",
      "find": "most += (j - i + 2) * stride - 1;",
      "replace": "most += (j - i) * stride + 1;"
    },
    {
      "name": "sampling: a time too close to tell is called short",
      "find": "else if (rest.most + loose + eps >= needS) unjudged.push(",
      "replace": "else if (false) unjudged.push("
    },
    {
      "name": "finding: not in the order the texts appear",
      "find": "[...texts.values()].sort((a, b) => a.first - b.first)",
      "replace": "[...texts.values()]"
    },
    {
      "name": "recorder: text under data-bleed not read",
      "find": "(SKIP.has(n.tagName) || !n.checkVisibility())",
      "replace": "(SKIP.has(n.tagName) || n.dataset?.bleed !== undefined || !n.checkVisibility())"
    },
    {
      "name": "verdict: a text that could not be timed hides the short ones",
      "find": "if (r.short.length) return { result: 'WARN',",
      "replace": "if (r.short.length && !blind) return { result: 'WARN',"
    },
    {
      "name": "verdict: a short text passes",
      "find": "if (r.short.length) return { result: 'WARN',",
      "replace": "if (r.short.length) return { result: 'pass',"
    },
    {
      "name": "verdict: a text that could not be timed passes",
      "find": "if (rest) return { result: 'SKIP',",
      "replace": "if (rest) return { result: 'pass',"
    },
    {
      "name": "verdict: a deck passes",
      "find": "if (kind !== 'film') return { result: 'SKIP',",
      "replace": "if (kind !== 'film') return { result: 'pass',"
    },
    {
      "name": "verdict: no text passes",
      "find": "if (!r.texts) return { result: 'SKIP',",
      "replace": "if (!r.texts) return { result: 'pass',"
    },
    {
      "name": "verdict: too few samples passes",
      "find": "if (r.coverage.status !== 'complete') return { result: 'SKIP',",
      "replace": "if (r.coverage.status !== 'complete') return { result: 'pass',"
    },
    {
      "name": "verdict: a film sampled with a stride passes",
      "find": "const gaps = stride > 1 ?",
      "replace": "const gaps = stride > 1000 ?"
    },
    {
      "name": "verdict: the values counted through are not on the line",
      "find": "const passing = r.counting ?",
      "replace": "const passing = false ?"
    },
    {
      "name": "verdict: what could not be judged is left off a warning",
      "find": "listOf(r.short, 320)}${rest ? ` · ${rest}` : ''}",
      "replace": "listOf(r.short, 320)}"
    },
    {
      "name": "sampled: nothing is taken off the proven time before it is called enough",
      "find": "if (shownS - loose + eps >= needS) continue;",
      "replace": "if (shownS + eps >= needS) continue;"
    },
    {
      "name": "sampled: nothing is added to the most it allows before a text is called short",
      "find": "else if (rest.most + loose + eps >= needS) unjudged.push(",
      "replace": "else if (rest.most + eps >= needS) unjudged.push("
    },
    {
      "name": "every frame: a sample is taken off there too",
      "find": "loose = stride > 1 ? dt : 0;",
      "replace": "loose = dt;"
    }
  ]
};
