// continuity-core.mjs — what `motion.mjs check` records from a drawn frame and how it is judged, for three
// gates: continuity (below), reading-time (recordText, analyseReading) and the fit half of pictures
// (recordPictures, judgePictures). Each has a recorder that runs in the page and a judge that runs in Node on
// the recording, so the judge is proved on plain data and the recorder on real pages.
//
// Continuity: frame-to-frame continuity of a film.
// The determinism gate proves that sampled instants reproduce; the layout gate judges rest poses.
// Neither looks at what happens BETWEEN frames. Because an engine film is a pure function of t,
// the tool can draw every frame in turn, record the box of every visible element, and ask the
// recording three questions:
//   jump          an element's x, y, width or height changed by more than 2 px in one step AND by
//                 more than three times what it moved in the step before and after — a snap inside
//                 a glide or out of stillness. FAIL: no product moves like that.
//   no entrance   an element went from absent (or under 2 % opacity) to full opacity in one step
//                 and then stays put: it did not move, grow or shrink into place on the next
//                 step, and nothing painted covers its whole box (a reveal from under a plate).
//                 WARN: fade it in or grow it out of what it comes from.
//   no exit       an element went from full opacity to gone in one step. WARN.
// A step inside a cut window (the kit's `cutHalf` either side of a scene start) or across a scene
// change is the cut, never judged. The first sample is the opening, never a pop. An element that
// was off the frame a sample earlier arrived by travel (a slam, a throw, the wipe plate), not by a
// pop: off-frame boxes are recorded with a flag and count as present for entrances and exits, but
// never for jumps. An element under a `data-snap` ancestor is meant to step and is not recorded.
// A child that moves with its parent is folded into the parent's line.
//
// recordBoxes() runs INSIDE the page (serialised by page.evaluate, so it is self-contained) and
// returns the visible boxes of one drawn frame; analyseContinuity() runs in Node on the recording.

export function recordBoxes() {
  const ids = (window.__fmContinuityIds ||= new WeakMap());
  const counter = (window.__fmContinuityCounter ||= { n: 0 });
  const W = innerWidth, H = innerHeight;
  const label = (el) => {
    const cls = el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : '';
    const id = el.id ? `#${el.id}` : '';
    const text = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 18);
    return `${el.tagName.toLowerCase()}${id}${cls}${text ? ` "${text}"` : ''}`;
  };
  const idOf = (el) => {
    if (!ids.has(el)) ids.set(el, { n: counter.n++, name: label(el) });
    return ids.get(el);
  };
  const items = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'].includes(el.tagName)) continue;
    if (el.closest('[data-snap]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width * r.height < 16) continue;
    // off the frame (within one frame's reach) is recorded with a flag: it arrived or left by travel
    const off = r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H;
    if (off && (r.right <= -W || r.bottom <= -H || r.left >= 2 * W || r.top >= 2 * H)) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    // a wrapper that paints nothing cannot be seen to jump; only what it holds can
    const bg = cs.backgroundColor;
    const paints = (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none'
      || parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth) > 0;
    const ownText = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    const isMedia = ['svg', 'IMG', 'VIDEO', 'CANVAS'].includes(el.tagName);
    if (!paints && !ownText && !isMedia && el.children.length) continue;
    if (el.closest('svg') && el.tagName !== 'svg') continue;
    let alpha = 1;
    for (let p = el; p && p !== document.documentElement && alpha > 0.02; p = p.parentElement) alpha *= Number(getComputedStyle(p).opacity);
    if (alpha <= 0.02) continue;
    const { n, name } = idOf(el);
    const pid = el.parentElement && el.parentElement !== document.body ? idOf(el.parentElement).n : -1;
    items.push([n, name, pid, r.left, r.top, r.width, r.height, Math.round(alpha * 1000) / 1000, off ? 1 : 0, paints ? 1 : 0]);
  }
  return items;
}

// frames: [{ t (s), scene, items: [[id, name, parentId, x, y, w, h, alpha, off, paints]] }], sampled `stride` frames apart.
// cuts: [{ start, half }] — the kit's scene starts with each cut's half-window (meta.scenes[].cutHalf).
export function analyseContinuity(frames, { fps = 30, stride = 1, cuts = [] } = {}) {
  const at = frames.map((f) => new Map(f.items.map((i) => [i[0], i])));
  const X = 3, Y = 4, WIDTH = 5, HEIGHT = 6, A = 7, OFF = 8, PAINTS = 9;
  const secs = (t) => `${t.toFixed(2)} s`;
  const inCut = (f) => cuts.some((c) => c.half > 0 && Math.abs(frames[f].t - c.start) <= c.half + 1e-6);
  const sameScene = (a, b) => frames[a].scene === frames[b].scene && !inCut(a) && !inCut(b);
  const on = (it) => it && !it[OFF];
  const jumps = [], noEntrance = [], noExit = [];

  // jump: f-2, f-1, f, f+1 all present in one scene; the step into f is large and out of step with its neighbours
  const found = [];
  for (let f = 2; f < frames.length - 1; f++) {
    if (!sameScene(f - 2, f + 1)) continue;
    for (const [id, it] of at[f]) {
      const a = at[f - 2].get(id), b = at[f - 1].get(id), c = at[f + 1].get(id);
      if (!on(a) || !on(b) || !on(it) || !on(c)) continue;
      for (const [axis, k] of [['x', X], ['y', Y], ['width', WIDTH], ['height', HEIGHT]]) {
        const d = it[k] - b[k];
        const calm = Math.max(Math.abs(b[k] - a[k]), Math.abs(c[k] - it[k]), 0.4);
        if (Math.abs(d) > 2 && Math.abs(d) > 3 * calm) {
          const prev = found.find((j) => j.id === id && j.axis === axis);
          if (prev) { prev.count++; continue; }
          found.push({ id, parent: it[2], name: it[1], f, t: frames[f].t, axis, d, count: 1 });
        }
      }
    }
  }
  // a parent's snap carries its children: report the outermost only
  for (const j of found.sort((p, q) => p.f - q.f)) {
    if (found.some((p) => p !== j && p.id === j.parent && p.f === j.f && p.axis === j.axis && Math.abs(p.d - j.d) < 0.6)) continue;
    jumps.push({
      id: j.id, name: j.name, axis: j.axis, deltaPx: Math.round(j.d * 10) / 10, t: j.t, count: j.count,
      message: `jump: ${j.name} ${j.axis} ${j.d > 0 ? '+' : ''}${j.d.toFixed(1)}px in one frame at ${secs(j.t)}${j.count > 1 ? `, ${j.count} times` : ''} — nothing moves by a step; ease it, or mark a deliberate step with data-snap`,
    });
  }

  // entrances and exits: judged on consecutive samples inside one scene, never on the first sample
  const full = (it) => it[A] >= 0.98;
  for (let f = 1; f < frames.length; f++) {
    if (!sameScene(f - 1, f)) continue;
    for (const [id, it] of at[f]) {
      if (at[f - 1].has(id) || it[OFF] || !full(it) || it[WIDTH] * it[HEIGHT] < 64) continue;
      // in place on arrival: the next sample (if any, same scene) shows it neither moving nor changing size
      const next = f + 1 < frames.length && sameScene(f, f + 1) ? at[f + 1].get(id) : null;
      const travelling = next && [X, Y, WIDTH, HEIGHT].some((k) => Math.abs(next[k] - it[k]) > 1);
      if (travelling) continue;
      // revealed, not popped: a painted box that is not its ancestor covers it whole at this sample
      const ancestors = new Set();
      for (let p = it[2]; p >= 0 && !ancestors.has(p); p = at[f].get(p)?.[2] ?? -1) ancestors.add(p);
      // (a plate may stop a hairline short of the line box: the leading above and below the ink), or a plate
      // still over most of it and on the move at the next sample: a reveal the sample caught part-way
      const tol = Math.max(2, 0.1 * Math.min(it[WIDTH], it[HEIGHT]));
      const overlap = (o) => {
        const w = Math.min(o[X] + o[WIDTH], it[X] + it[WIDTH]) - Math.max(o[X], it[X]);
        const h = Math.min(o[Y] + o[HEIGHT], it[Y] + it[HEIGHT]) - Math.max(o[Y], it[Y]);
        return w > 0 && h > 0 ? (w * h) / (it[WIDTH] * it[HEIGHT]) : 0;
      };
      const plates = [...at[f].values()].filter((o) => o !== it && o[PAINTS] && !ancestors.has(o[0]) && o[2] !== id);
      const covered = plates.some((o) => o[X] <= it[X] + tol && o[Y] <= it[Y] + tol && o[X] + o[WIDTH] >= it[X] + it[WIDTH] - tol && o[Y] + o[HEIGHT] >= it[Y] + it[HEIGHT] - tol);
      const revealing = plates.some((o) => {
        if (overlap(o) < 0.7) return false;
        const then = next ? at[f + 1].get(o[0]) : null;
        return !then || [X, Y, WIDTH, HEIGHT].some((k) => Math.abs(then[k] - o[k]) > 1);
      });
      if (covered || revealing) continue;
      noEntrance.push({ id, name: it[1], t: frames[f].t, message: `appears with no entrance: ${it[1]} shows at full size and opacity in one frame at ${secs(frames[f].t)} — fade it in, or grow it out of what it comes from` });
    }
    for (const [id, was] of at[f - 1]) {
      if (at[f].has(id) || was[OFF] || !full(was) || was[WIDTH] * was[HEIGHT] < 64) continue;
      // it was not already on its way out (moving or changing size on the step before)
      const before = f >= 2 && sameScene(f - 2, f - 1) ? at[f - 2].get(id) : null;
      const leaving = before && [X, Y, WIDTH, HEIGHT].some((k) => Math.abs(before[k] - was[k]) > 1);
      if (leaving) continue;
      noExit.push({ id, name: was[1], t: frames[f].t, message: `vanishes with no exit: ${was[1]} goes from full opacity to gone in one frame at ${secs(frames[f].t)} — fade it out (or move it out of view) before it is removed` });
    }
  }

  const samples = frames.length;
  const reasons = [];
  if (samples < 4) reasons.push(`only ${samples} frame(s) sampled`);
  if (samples && !frames.some((f) => f.items.length)) reasons.push('no visible element was recorded');
  const coverage = { status: reasons.length ? 'inconclusive' : 'complete', samples, stride, fps, spanS: samples ? frames[samples - 1].t - frames[0].t : 0, reasons };
  return { jumps, noEntrance, noExit, coverage };
}

// ------------------------------------------------------------------------------------------------ reading time
//
// The rule is the reference's (references/motion-media.md §3): "Reading costs about 0.3 s a word on top of a
// line's arrival time." The reference states no minimum, so there is no floor: one word needs 0.3 s.
export const SECONDS_PER_WORD = 0.3;
// Under this opacity a text reads as gone: the number the kit's rest-pose audit uses for "seen at all".
const TEXT_PRESENT = 0.05;
// "On top of a line's arrival time": a text is being read once it has stopped arriving and until it starts to
// leave. Stopped is a speed, so a stride does not change it: one pixel a frame at 30 fps, the step up to which
// the continuity analysis above calls an element in place (its "moving" tests are all "more than 1 px")...
const REST_PX_PER_S = 30;
// ...and an opacity that changes by no more than 0.01 a frame at 30 fps. A fade is far above it: the slowest
// duration token of the engine's motion fixtures, 500 ms, fades at 2 a second on average.
const REST_OPACITY_PER_S = 0.3;

// A word is a run of characters between spaces that holds a letter or a digit: a number, a percentage and a
// short label each count once; a dash, a bullet or an arrow alone is not a word. A script written without
// spaces is not split: a sentence of it counts as one word (a stated limit of the gate).
export function wordsOf(text) {
  return String(text ?? '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

// Runs INSIDE the page (serialised by page.evaluate, so it is self-contained): the text blocks of the frame now
// drawn. A block is the text that shares one line-box owner: the nearest ancestor that is not inline. Returns
// [[id, text, alpha, x, y, w, h, cut]] with cut 0 whole · 1 cut by a window (a clipping box smaller than the
// frame) · 2 cut by the frame. Not read: what is not rendered, an inline <svg>, and anything painted (a picture,
// a canvas, a video). No attribute takes a text out: data-bleed is the layout audit's, and its text is timed.
export function recordText() {
  const ids = (window.__fmTextIds ||= new WeakMap());
  const counter = (window.__fmTextCounter ||= { n: 0 });
  const W = innerWidth, H = innerHeight;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'svg']);
  const styles = new Map();
  const cs = (el) => { let s = styles.get(el); if (!s) styles.set(el, (s = getComputedStyle(el))); return s; };
  const inline = (el) => { const d = cs(el).display; return d.startsWith('inline') || d === 'contents'; };
  const blockOf = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) if (!inline(n)) return n; return document.body; };
  // a line is inside a box when its ends are and its middle is: glyphs that only poke out of a tight line box are whole
  const inside = (r, box) => r.left >= box.left - 1 && r.right <= box.right + 1 && (r.top + r.bottom) / 2 >= box.top && (r.top + r.bottom) / 2 <= box.bottom;
  const frame = { left: 0, top: 0, right: W, bottom: H };
  const blocks = new Map();
  const gap = (el) => blocks.get(blockOf(el))?.parts.push(' ');
  const range = document.createRange();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeType === 1 && (SKIP.has(n.tagName) || !n.checkVisibility()) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  while (walker.nextNode()) {
    const n = walker.currentNode;
    if (n.nodeType === 1) {
      // a line break, or a block inside the block, separates the words either side of it
      if (n.tagName === 'BR' || !inline(n)) gap(n.parentElement);
      continue;
    }
    const p = n.parentElement;
    if (!n.data.trim()) { gap(p); continue; }
    if (cs(p).visibility !== 'visible') continue;
    range.selectNodeContents(n);
    const lines = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    if (!lines.length) continue;
    let alpha = 1, cut = lines.every((r) => inside(r, frame)) ? 0 : 2;
    for (let a = p; a && a !== document.documentElement; a = a.parentElement) {
      const s = cs(a);
      alpha *= Number(s.opacity);
      if (cut === 1 || (s.overflowX === 'visible' && s.overflowY === 'visible')) continue;
      const box = a.getBoundingClientRect();
      // a clipper as large as the frame (the body, a scene) cuts as the frame does; a smaller one is a window
      if (!lines.every((r) => inside(r, box))) cut = box.width >= W - 1 && box.height >= H - 1 ? 2 : 1;
    }
    const owner = blockOf(p);
    let rec = blocks.get(owner);
    if (!rec) blocks.set(owner, (rec = { parts: [], alpha: 1, cut: 0, l: Infinity, t: Infinity, r: -Infinity, b: -Infinity }));
    rec.parts.push(n.data);
    rec.alpha = Math.min(rec.alpha, alpha);   // a block is as visible as its faintest word
    rec.cut = rec.cut === 1 || cut === 1 ? 1 : Math.max(rec.cut, cut);
    for (const r of lines) { rec.l = Math.min(rec.l, r.left); rec.t = Math.min(rec.t, r.top); rec.r = Math.max(rec.r, r.right); rec.b = Math.max(rec.b, r.bottom); }
  }
  const out = [];
  for (const [el, rec] of blocks) {
    if (!ids.has(el)) ids.set(el, counter.n++);
    out.push([ids.get(el), rec.parts.join('').replace(/\s+/g, ' ').trim(), Math.round(rec.alpha * 1000) / 1000, rec.l, rec.t, rec.r - rec.l, rec.b - rec.t, rec.cut]);
  }
  return out;
}

// frames: [{ t (s), scene, items: [[id, text, alpha, x, y, w, h, cut]] }], sampled `stride` frames apart at `fps`
// (both required: neither is assumed), every time on the piece's own clock. One verdict per distinct text,
// however many elements carry it:
//   short      it is at rest for less than its words need. `shownS` is the time at rest, `onScreenS` the time it
//              is whole on the frame (moving or fading included), `needS` words × SECONDS_PER_WORD.
//   unjudged   its time could not be measured, and why: 'never-whole' (always cut by what clips it),
//              'in-transit' (it only passes through a window: a drum, a reel, a ticker), 'never-at-rest' (on
//              screen long enough, but moving or fading the whole time), 'too-coarse' (sampled with a stride,
//              and its time could be either side of what it needs). Never a finding and never a pass.
// What is counted: a sample where the text is present (opacity from TEXT_PRESENT up), whole, and still against
// the sample before or after it. The same text in two elements is one text: its showings add up, and two at
// once are not counted twice.
// A text an element replaces with another is a showing of its own: three captions in one element are three
// texts. One exception, counted in `counting` so that the line can say it: a text that differs from the one
// that replaces it only in its digits is a value counting (a counter, a timecode), and only the value it lands
// on is timed.
// With a stride, n samples in a row prove (n − 1) × stride + 1 frames and allow (n + 1) × stride − 1. Rest is
// read as the average speed between two samples, so the tail of a fade can count as rest one sample early or
// late: with a stride one sample is taken off the smaller and added to the larger before either is compared.
// A text has its time only when the smaller is then enough, is short only when the larger is then too
// little, and is not judged in between. On every frame nothing is taken off.
export function analyseReading(frames, { fps, stride } = {}) {
  if (!(fps > 0)) throw new TypeError('analyseReading needs the frame rate (fps) the frames were drawn at');
  if (!(stride >= 1)) throw new TypeError('analyseReading needs the stride the frames were sampled at');
  const ID = 0, TEXT = 1, A = 2, X = 3, Y = 4, WIDTH = 5, HEIGHT = 6, CUT = 7;
  const dt = stride / fps, eps = 1e-9;
  const at = frames.map((f) => new Map(f.items.filter((i) => i[A] >= TEXT_PRESENT).map((i) => [i[ID], i])));
  const still = (a, b) => Boolean(a && b) && !a[CUT] && !b[CUT] && a[TEXT] === b[TEXT]
    && Math.abs(a[A] - b[A]) <= REST_OPACITY_PER_S * dt + eps
    && [X, Y, WIDTH, HEIGHT].every((k) => Math.abs(a[k] - b[k]) <= REST_PX_PER_S * dt + eps);
  const digitless = (t) => t.replace(/\d(?:[\d.,]*\d)?/g, '0');
  const texts = new Map();
  let counting = 0;
  for (const id of new Set(at.flatMap((m) => [...m.keys()]))) {
    for (let f = 0; f < frames.length; f++) {
      if (!at[f].has(id)) continue;
      let end = f;
      while (end + 1 < frames.length && at[end + 1].has(id)) end++;
      // one stay on screen, f to end, cut into showings: each run of samples whose text is the same but for its digits
      for (let s = f; s <= end;) {
        let e = s;
        while (e + 1 <= end && digitless(at[e + 1].get(id)[TEXT]) === digitless(at[s].get(id)[TEXT])) e++;
        const text = at[e].get(id)[TEXT], words = wordsOf(text);
        if (words) {
          const values = new Set();
          for (let k = s; k <= e; k++) values.add(at[k].get(id)[TEXT]);
          counting += values.size - 1;
          let rec = texts.get(text);
          if (!rec) texts.set(text, (rec = { text, words, first: s, whole: new Set(), rested: new Set(), counted: 0, transit: 0 }));
          rec.first = Math.min(rec.first, s);
          for (let k = s; k <= e; k++) {
            const it = at[k].get(id);
            if (it[TEXT] !== text || it[CUT]) continue;
            const before = k > 0 ? at[k - 1].get(id) : undefined, after = k + 1 < frames.length ? at[k + 1].get(id) : undefined;
            rec.whole.add(k);
            if (still(before, it) || still(it, after)) rec.rested.add(k);
            // where a showing ends: carried out of a window with the same words is transit; anything else is an exit
            if (after && after[TEXT] === text && !after[CUT]) continue;
            if (after && after[TEXT] === text && after[CUT] === 1) rec.transit++; else rec.counted++;
          }
        }
        s = e + 1;
      }
      f = end;
    }
  }
  // the frames a set of samples proves, and the most it allows
  const span = (set) => {
    const xs = [...set].sort((a, b) => a - b);
    let sure = 0, most = 0;
    for (let i = 0; i < xs.length;) {
      let j = i;
      while (j + 1 < xs.length && xs[j + 1] === xs[j] + 1) j++;
      sure += (j - i) * stride + 1;
      most += (j - i + 2) * stride - 1;
      i = j + 1;
    }
    return { sure: sure / fps, most: most / fps };
  };
  const short = [], unjudged = [];
  const quote = (t) => `"${t.length > 60 ? `${t.slice(0, 59)}…` : t}"`;
  const count = (n) => `${n} word${n === 1 ? '' : 's'}`;
  for (const rec of [...texts.values()].sort((a, b) => a.first - b.first)) {
    const needS = rec.words * SECONDS_PER_WORD, rest = span(rec.rested), onScreenS = span(rec.whole).sure;
    const shownS = rest.sure, loose = stride > 1 ? dt : 0;   // one sample, when sampled
    if (shownS - loose + eps >= needS) continue;
    const base = { text: rec.text, words: rec.words, needS };
    if (!rec.whole.size) unjudged.push({ ...base, why: 'never-whole', message: `${quote(rec.text)} is never whole on the frame (what clips it always cuts it), so its time cannot be measured` });
    else if (!rec.counted) unjudged.push({ ...base, why: 'in-transit', message: `${quote(rec.text)} only passes through a window that clips it (a drum, a reel, a ticker), so it is not timed as a text to read` });
    else if (rest.most + loose + eps >= needS) unjudged.push({ ...base, why: 'too-coarse', message: `${quote(rec.text)} is at rest for between ${Math.max(0, shownS - loose).toFixed(2)} s and ${(rest.most + loose).toFixed(2)} s (sampled every ${stride} frames) and needs ${needS.toFixed(2)} s: too close to tell` });
    else if (!rec.rested.size && onScreenS + eps >= needS) unjudged.push({ ...base, why: 'never-at-rest', message: `${quote(rec.text)} is on screen for ${onScreenS.toFixed(2)} s but never at rest (it moves or fades the whole time), so its reading time cannot be measured` });
    else {
      const first = Math.min(...rec.whole);
      short.push({ ...base, scene: frames[first].scene, t: frames[first].t, shownS, onScreenS,
        message: `${quote(rec.text)} (${count(rec.words)}, scene ${frames[first].scene}, from ${frames[first].t.toFixed(2)} s): at rest for ${shownS.toFixed(2)} s of the ${onScreenS.toFixed(2)} s it is on screen; reading it takes ${needS.toFixed(2)} s (${SECONDS_PER_WORD} s a word) — hold it longer, or say it in fewer words` });
    }
  }
  const samples = frames.length;
  const reasons = samples < 4 ? [`only ${samples} frame(s) sampled`] : [];
  return { coverage: { status: reasons.length ? 'inconclusive' : 'complete', samples, stride, fps, reasons }, texts: texts.size, counting, short, unjudged };
}

const listOf = (xs, max) => `${xs.slice(0, 6).map((x) => (x.message.length > max ? `${x.message.slice(0, max - 1)}…` : x.message)).join('; ')}${xs.length > 6 ? `; and ${xs.length - 6} more (--json lists them)` : ''}`;

// The reading-time line of the gate, from an analysis: { result: 'pass' | 'WARN' | 'SKIP', detail }. A short text
// warns, and a text that could not be judged never hides it. Everything else that was not judged is a SKIP that
// says what: a deck, too few samples, no text, a text that could not be timed, a film sampled with a stride.
// A pass says that every text found had its time on every frame of the film, and nothing less.
export function readingVerdict(kind, r) {
  if (kind !== 'film') return { result: 'SKIP', detail: 'not judged for a deck: a pose holds until the presenter presses, so the speaker gives each text its time' };
  const { samples, stride, fps } = r.coverage;
  const sampled = `${samples} frame(s)${stride > 1 ? ` every ${stride} (${(stride / fps).toFixed(2)} s)` : ', every frame'}`;
  if (r.coverage.status !== 'complete') return { result: 'SKIP', detail: `inconclusive: ${r.coverage.reasons.join('; ')} (${sampled})` };
  const blind = r.unjudged.length ? `${r.unjudged.length} text(s) could not be judged: ${listOf(r.unjudged, 320)}` : '';
  const gaps = stride > 1 ? `sampled ${sampled}: a text shown only between two samples is not seen` : '';
  const passing = r.counting ? ` · ${r.counting} value(s) a number counted through are its entrance, not timed` : '';
  const rest = [blind, gaps].filter(Boolean).join(' · ');
  if (r.short.length) return { result: 'WARN', detail: `${r.short.length} of ${r.texts} text(s) shown for less time than reading takes: ${listOf(r.short, 320)}${rest ? ` · ${rest}` : ''}${passing}` };
  if (!r.texts) return { result: 'SKIP', detail: `could not judge: no text found on ${sampled}` };
  if (rest) return { result: 'SKIP', detail: `could not judge the whole film: ${rest} · the other ${r.texts - r.unjudged.length} text(s) are at rest for at least ${SECONDS_PER_WORD} s a word on the frames sampled${passing}` };
  return { result: 'pass', detail: `${r.texts} text(s) over ${sampled}: each is at rest for at least ${SECONDS_PER_WORD} s a word${passing}` };
}

// ------------------------------------------------------------------------------------------------- picture fit
//
// How far a box's shape may be from its picture's before a fill is a stretch or a cover is a crop, as a share of
// the aspect ratio. Measured, not guessed: the kit's phone screen holds a 390 × 844 capture 0.3 % to 0.5 % off
// (the screen's rounded pixel sizes) and a 9:20 capture 2.1 % off, while the shapes a piece mixes by mistake
// (9:19.5 into 9:18, 16:10 into 3:2) start at 7 %. 3 % sits between the two groups. The same share is the most
// a transform may scale one axis past the other before it is a squash.
export const ASPECT_TOLERANCE = 0.03;
// How many times its own pixels a bitmap may be drawn at before it is soft. Measured: the engine's device golden
// draws its clip at 1.06 (phone) and 1.22 (tablet), and the films this check was first run over draw every
// bitmap at 1.0 or under. 1.5 clears those and stays under 2, where every source pixel covers four.
export const SOFT_SCALE = 1.5;
// A source this many pixels or fewer along a side has nothing in it to distort or to run out of: a one-pixel
// rule, a swatch, a gradient strip one to four pixels thick (the widths such strips are exported at). From five
// pixels a side a source can hold a shape, and is judged.
export const TINY_SOURCE = 4;

// Runs INSIDE the page (self-contained): every rendered <img> and <canvas> of the frame now drawn, with the
// picture's own pixels, the content box it is fitted into (computed, so not rounded and not transformed), its
// object-fit, and what the transforms up the tree do to it: `k`, how many times the axis they enlarge most is
// enlarged (zoom included), and `squash`, how much more they scale one axis than the other (0 for a uniform
// scale or a turn in the plane). A transform in depth (a tilted device) is not read, and `depth` says so.
// A crop the piece means is marked on the picture itself with data-crop. Not read: a <video> (no fixture can
// prove it), a CSS background image, an <image> inside an svg.
export function recordPictures() {
  const ids = (window.__fmPictureIds ||= new WeakMap());
  const counter = (window.__fmPictureCounter ||= { n: 0 });
  const px = (v) => parseFloat(v) || 0;
  const out = [];
  for (const el of document.querySelectorAll('img, canvas')) {
    if (!el.checkVisibility({ visibilityProperty: true })) continue;
    const tag = el.tagName.toLowerCase();
    const cs = getComputedStyle(el);
    const [natW, natH] = tag === 'img' ? [el.naturalWidth, el.naturalHeight] : [el.width, el.height];
    let boxW = px(cs.width), boxH = px(cs.height);
    if (cs.boxSizing === 'border-box') {
      boxW -= px(cs.paddingLeft) + px(cs.paddingRight) + px(cs.borderLeftWidth) + px(cs.borderRightWidth);
      boxH -= px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.borderTopWidth) + px(cs.borderBottomWidth);
    }
    // the linear part of every flat transform from the picture up, multiplied in order: [a c; b d]
    let a = 1, b = 0, c = 0, d = 1, depth = false;
    const apply = (ma, mb, mc, md) => { [a, b, c, d] = [ma * a + mc * b, mb * a + md * b, ma * c + mc * d, mb * c + md * d]; };
    for (let n = el; n; n = n.parentElement) {
      const s = n === el ? cs : getComputedStyle(n);
      if (s.transform && s.transform !== 'none') {
        const m = new DOMMatrixReadOnly(s.transform);
        if (m.is2D) apply(m.a, m.b, m.c, m.d); else depth = true;
      }
      if (s.scale && s.scale !== 'none') { const [sx, sy = sx] = s.scale.split(/\s+/).map(Number); apply(sx, 0, 0, sy); }
    }
    // the two scales of that matrix (its singular values): the same for a uniform scale however it is turned
    const sum = a * a + b * b + c * c + d * d, det = Math.abs(a * d - b * c);
    const root = Math.sqrt(Math.max(0, sum * sum - 4 * det * det));
    const most = Math.sqrt((sum + root) / 2), least = Math.sqrt(Math.max(0, (sum - root) / 2));
    const src = el.currentSrc || el.getAttribute('src') || '';
    const file = src.startsWith('data:') ? '' : src.split(/[?#]/)[0].split('/').pop();
    const alt = (el.getAttribute('alt') || '').trim();
    const what = `${tag}${el.id ? `#${el.id}` : el.classList.length ? `.${el.classList[0]}` : ''}${alt ? ` "${alt.slice(0, 40)}"` : file ? ` (${file.slice(0, 40)})` : ''}`;
    if (!ids.has(el)) ids.set(el, counter.n++);
    // computed sizes are the sizes before `zoom`, so the zoom in force on the element is enlargement too
    out.push({ id: ids.get(el), what, natW, natH, boxW, boxH, fit: cs.objectFit, k: (el.currentCSSZoom ?? 1) * most,
      squash: least > 0 ? most / least - 1 : 0, depth,
      vector: /^data:image\/svg/i.test(src) || /\.svg$/i.test(src.split(/[?#]/)[0]), crop: el.dataset.crop !== undefined });
  }
  return out;
}

// pictures: recordPictures() records, each with `where` (the rest or pose it was seen at). A picture seen at
// several rests is one picture, judged at its worst.
//   stretched  object-fit: fill into a box whose shape is more than ASPECT_TOLERANCE off the picture's, or a
//              transform that scales one axis more than ASPECT_TOLERANCE past the other. Never right, so
//              nothing excuses it. A vector has no pixels for a fill to stretch; a transform squashes it too.
//   cropped    object-fit: cover into such a box: part of the picture is cut away. A crop the piece means is
//              declared with data-crop on the picture and counted in `declared`, not reported.
//   soft       drawn at more than SOFT_SCALE times its own pixels (the fit's scale times `k`).
// contain letterboxes and is never a finding. A source of TINY_SOURCE pixels or fewer a side is counted in
// `plain` and not judged at all, so it is not one of `measured`. A picture the recorder saw under a transform
// in depth is counted in `depth`: its fit is judged like any other, the transform in depth is not read.
export function judgePictures(pictures) {
  const eps = 1e-9;
  const n = (v) => String(+Number(v).toFixed(1));
  const seen = new Map();
  for (const p of pictures) {
    if (!(p.natW > 0 && p.natH > 0 && p.boxW > 0 && p.boxH > 0)) continue;
    let rec = seen.get(p.id);
    if (!rec) seen.set(p.id, (rec = { stretched: null, cropped: null, soft: null, declared: false, plain: false, depth: false }));
    if (Math.min(p.natW, p.natH) <= TINY_SOURCE) { rec.plain = true; continue; }
    if (p.depth) rec.depth = true;
    const sx = p.boxW / p.natW, sy = p.boxH / p.natH;
    const natural = p.natW / p.natH, box = p.boxW / p.boxH;
    const off = Math.max(natural, box) / Math.min(natural, box) - 1;
    const fitScale = p.fit === 'contain' ? Math.min(sx, sy) : p.fit === 'none' ? 1 : p.fit === 'scale-down' ? Math.min(1, sx, sy) : Math.max(sx, sy);
    const one = { ...p, off, sx, sy, fitScale, scale: fitScale * (p.k ?? 1) };
    const byFit = p.fit === 'fill' && !p.vector ? off : 0, bySquash = p.squash ?? 0;
    const worst = Math.max(byFit, bySquash);
    if (worst > ASPECT_TOLERANCE + eps && worst > (rec.stretched?.worst ?? 0)) rec.stretched = { ...one, worst, by: byFit >= bySquash ? 'fit' : 'transform' };
    if (off > ASPECT_TOLERANCE + eps && p.fit === 'cover') {
      if (p.crop) rec.declared = true;
      else if (off > (rec.cropped?.off ?? 0)) rec.cropped = one;
    }
    if (one.scale > SOFT_SCALE + eps && !p.vector && one.scale > (rec.soft?.scale ?? 0)) rec.soft = one;
  }
  const stretched = [], cropped = [], soft = [];
  let declared = 0, plain = 0, depth = 0;
  for (const rec of seen.values()) {
    if (rec.declared) declared++;
    if (rec.plain) plain++;
    if (rec.depth) depth++;
    if (rec.stretched) {
      const p = rec.stretched, pct = Math.round(p.worst * 100);
      stretched.push({ id: p.id, what: p.what, where: p.where, by: p.by, offPct: pct,
        message: p.by === 'fit'
          ? `${p.what} (${p.where}): a ${p.natW} × ${p.natH} picture is drawn ${n(p.boxW)} × ${n(p.boxH)} with object-fit: fill, its shape off by ${pct} % — a stretched picture is never right: give the box the picture's shape, or set object-fit: contain (whole) or cover (cut)`
          : `${p.what} (${p.where}): a transform scales one axis ${pct} % more than the other, so the picture is squashed — a stretched picture is never right: scale both axes alike` });
    }
    if (rec.cropped) {
      const p = rec.cropped;
      // cover draws at the larger ratio: the side with the smaller one runs past the box
      const side = p.sx > p.sy ? 'height' : 'width';
      const own = side === 'height' ? p.natH : p.natW;
      const cutPx = own - (side === 'height' ? p.boxH : p.boxW) / p.fitScale;
      cropped.push({ id: p.id, what: p.what, where: p.where, side, cutPx: Math.round(cutPx), cutPct: Math.round((cutPx / own) * 100),
        message: `${p.what} (${p.where}): object-fit: cover cuts ${Math.round((cutPx / own) * 100)} % of its ${side} (${Math.round(cutPx)} px of ${own}) to fill a ${n(p.boxW)} × ${n(p.boxH)} box — meant? mark the picture data-crop; else give the box the picture's shape, or set object-fit: contain` });
    }
    if (rec.soft) {
      const p = rec.soft;
      soft.push({ id: p.id, what: p.what, where: p.where, scale: p.scale,
        message: `${p.what} (${p.where}): drawn at ${p.scale.toFixed(2)} times its own pixels (it has ${p.natW} × ${p.natH}) — past ${SOFT_SCALE} times a picture is soft: use a larger source, or draw it smaller` });
    }
  }
  return { measured: seen.size - plain, declared, plain, depth, stretched, cropped, soft };
}

// What the pictures gate cannot see, said on its line.
export const PICTURES_LIMIT = 'measured at rest poses only, so a zoom or a squash between them is not read; a transform in depth, a <video>, a CSS background image and an <image> inside an svg are not measured; an object-fit: none that cuts a picture is not reported, and the rotate property is not composed with the transforms around it';

// The pictures line of the gate: { result: 'pass' | 'WARN' | 'FAIL' | 'SKIP', detail }. `missing` is the kit's
// list of pictures that did not decode; `fit` is judgePictures' answer, or null with `why` when the rest poses
// could not be drawn: then the fit is not judged and the line says so (FAIL only for a missing picture, else SKIP).
export function picturesVerdict({ missing, fit, why, rests, unseen, videos }) {
  const clip = (u) => (u.length > 120 ? `${u.slice(0, 119)}…` : u);
  const decoded = missing.length ? `${missing.length} picture(s) did not decode: ${missing.map(clip).join(', ')}` : 'every <img> decoded';
  if (!fit) return { result: missing.length ? 'FAIL' : 'SKIP', detail: `${decoded} · fit not measured: ${why}` };
  const found = fit.stretched.length + fit.cropped.length + fit.soft.length;
  const parts = [
    decoded,
    fit.stretched.length && `${fit.stretched.length} stretched: ${listOf(fit.stretched, 320)}`,
    fit.cropped.length && `${fit.cropped.length} cropped: ${listOf(fit.cropped, 320)}`,
    fit.soft.length && `${fit.soft.length} soft: ${listOf(fit.soft, 320)}`,
    !found && (fit.measured
      ? `${fit.measured} picture(s) measured at ${rests} rest pose(s): none stretched or cut to another shape (past ${ASPECT_TOLERANCE * 100} % apart), none drawn past ${SOFT_SCALE} times its own pixels`
      : !fit.plain && `no <img> or <canvas> on screen at ${rests} rest pose(s): nothing to measure`),
    fit.declared && `${fit.declared} crop(s) declared with data-crop`,
    fit.plain && `${fit.plain} picture(s) of ${TINY_SOURCE} px or less a side: not judged`,
    fit.depth && `${fit.depth} picture(s) under a transform in depth: the fit is judged, the transform in depth is not read`,
    videos > 0 && `${videos} <video> element(s): not measured`,
    unseen > 0 && `${unseen} picture element(s) on screen at no rest pose: not measured`,
  ].filter(Boolean);
  return { result: missing.length || fit.stretched.length ? 'FAIL' : fit.cropped.length || fit.soft.length ? 'WARN' : 'pass', detail: `${parts.join(' · ')} (limit: ${PICTURES_LIMIT})` };
}
