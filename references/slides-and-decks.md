# Slides and decks

Rules for generating slide decks and editorial figure pages as lock-verified artifacts.
A deck is a sequence of lock screens (1920x1080 unless the lock says otherwise); every
slide passes the same gates as an app screen.

Adapted from `diagram-design` by Cathryn Lavery (MIT, github.com/cathrynlavery/diagram-design):
its full-editorial page grammar and consultant-quadrant variant, generalized to deck surfaces
under a lock. Pair with diagram-craft.md and dataviz-craft.md for the figures themselves.

## Deck-level rules

- **One idea per slide.** The slide title states the takeaway as a sentence, not a topic
  ("Retention doubles after the first saved search", not "Retention"). If a slide needs two
  ideas, it is two slides. Match word intensity to actual magnitude: "collapses" over a
  3% dip reads as spin and costs the whole deck its credibility.
- **A deck that never states its ask ends without an outcome.** Somewhere before the
  close, one slide names the decision or action requested, with the trade-offs.
- **A deck has one visual system.** Same tokens, same type roles, same figure grammar on
  every slide. Register the deck's slides as screens sharing one lock; a per-slide style
  change is drift, and the gate should catch it.
- Density budget per slide: headline, at most one figure, at most 3 supporting elements
  (cards, stats, bullets). Six-bullet slides are documents, not slides.
- Accent discipline is per-slide: 1-2 accent elements. Across the deck, use the accent for
  the same semantic job every time (the recommendation, the focal series, the decision).
- Slide numbers, section eyebrows, and footers come from the type scale's smallest tracked
  mono role, muted.

## Story decks: a deck that explains how something came to be

When a deck tells how a thing was made, or why a way of working changed, it is a story, not a
feature tour. A list of capabilities gives the audience nothing to follow; a sequence of
decisions does.

- **The arc.** What was happening (the pain, in the presenter's own facts) → what they wanted
  (two or three goals) → what they did → what it changed → the turn (the feedback, event or
  idea that forced the next step) → what they did next → how it works now, step by step → the
  audience's turn (install it, use it, report a bug). Each part takes one to five slides.
- **Every decision carries its why and its without-it.** "Why we did this" and "what would
  have happened if we had not" sit beside each other, short, on the slide that shows the
  decision. A decision with no consequence named is a fact, not a story beat.
- **Examples before the explanation.** Show one real case, then a second, then say how it
  works. The real case is a stylised screenshot of the actual tool (cropped, framed, with
  numbered pins), not a mock.
- **The presenter's dictated story wins.** When the presenter tells the story in their own
  words, rebuild the deck around it; keep their order and their facts, and drop whatever
  framing the deck had before.
- **Facts come from the record, and the record wins over memory.** Times, counts, quotes and
  answers come from logs, commits and transcripts. When the presenter's account and the record
  disagree ("overnight" in the account, two evening hours in the log), the slide says what the
  record says and the presenter is told. Anything invented for illustration (typical requests
  in chat bubbles, a list of teams) is reported to the presenter as illustrative before the
  deck is shown. A paraphrase set as a quote is flagged the same way.
- **An emphasis the presenter asks for gets slides of its own**, a short section with its own
  divider, not a sentence inside another slide.
- **No signature, no self-describing footer.** Unless asked, the deck carries no author name,
  byline or photo, and the footer carries the page number only; a running footer that repeats
  the deck's title ("X, how it was made") is chrome that says nothing.

## Words and lines

- **Plain voice.** Short sentences that say the thing. No metaphors, no throat-clearing, no
  phrases that sound generated. A few hard takes (one short opinion per slide at most) keep it
  alive; a simple formula ("brief + checks = visual") beats a paragraph. Prefer a diagram or a
  real image over text; a slide that needs a paragraph is a document.
- **No stub lines.** When text wraps, every line after the first is at least half as wide as
  the widest line of that block. One or two words alone on the last line fail. Fix by
  rewriting the first line shorter, by a deliberate break per format, or by widening the
  measure, never by shrinking the type. Lines should use the width the layout gives them;
  a title broken early with a third of the row empty fails the same way.
- **Measure it; do not judge it by eye.** `text-wrap: pretty` (and `balance` on headings)
  helps and proves nothing. In the rendered page, take each word's client rects, group them
  into lines by their top edge, and compare each line's width with the block's widest line.
  Run it on every format; a break that is right in one format is usually wrong in the other.

## Process change: the before/after journey

To show how a way of working changed, draw two journeys, one above the other, on the same
column grid: before on top, now underneath.

- One horizontal lane per actor, labelled on the left; one column per step; a step is a box
  in its actor's lane. Hand-offs between lanes are smooth curves that leave a box and arrive
  at the next box's side. Straight connectors only within a lane.
- The step everyone waited on is marked once (the deck's ink or accent fill), and so is the
  new actor that replaces it. A loop (a change request that sends work back) is a small
  badge on the step that loops, named in the journey's caption.
- Keep the lane of the actor whose work disappeared, and fill it with one pill that says so.
  The empty lane is the point of the slide.
- Each journey's caption counts what the reader should compare: people, hand-offs, loops.
  Shared columns make the shorter journey visibly shorter; do not stretch it to fill the row.
- Labels are short in a narrow format and may be full sentences in a wide one, from the same
  source.

## Page anatomy (title + figure slides)

The editorial page grammar, top to bottom:

1. **Eyebrow**: small tracked uppercase mono (section or type tag).
2. **Title**: the display face from the lock, one line if possible, sentence-case takeaway.
3. **Optional subtitle**: one line in the secondary text color.
4. **Figure**: the diagram or chart, sitting directly on the slide background by default.
   A framed variant (secondary surface + hairline border + small radius + padding) is opt-in
   for card-heavy layouts, not the default: extra chrome fights the figure.
5. **Summary cards**: 2-3 cards with varied widths (for example 1.1fr / 1fr / 0.9fr), each
   with an eyebrow, a 7px role dot, a short title, and at most 3 items. Surface fill, 1px
   hairline border, small radius, no shadows.
6. **Footer / colophon**: source, date, page number in muted mono over a hairline rule.

Typography contrast is load-bearing: display face for the title, sans for labels and body,
mono strictly for technical content (tags, axes, numbers, footers). Three families maximum,
all from the lock; if the brand is all-sans, use weight and size contrast to do the serif's
job, and never introduce an off-lock face.

## The 2x2 (quadrant) slide

Two distinct grammars; never mix them:

- **Positioning quadrant**: axes are measurements, items are labeled dots (r=4) placed by
  value, accent on the single "do first" item, up to 12 items. Position carries the meaning.
- **Scenario matrix (consultant special)**: axes are ranges with double-ended arrows, cells
  are four named scenarios with 1-3 line descriptions, numbered corner tags whose dimension
  words match the axis labels exactly, and exactly one focal cell (accent tint + accent
  stroke). No dots; the four names carry the meaning.

Shared rules: axis labels are one word at each arrow tip (no arrow glyphs in the text, no
HIGH/LOW parentheticals, never bold, never on the axis line); the axis cross passes between
cells, not through them; four filled rainbow quadrants are an instant fail; unnamed cells
("Scenario 1") ship only as templates, never as finished slides.

## Dark slides

Decks often need a dark variant for stage projection. The lock carries both color schemes;
the derivation rule when capturing: flip ink-derived rgba values to paper-derived at the
same opacities, and shift the accent slightly brighter so it holds on dark ground. Each
slide declares its scheme; mixing schemes within one slide is a lint ERROR (`scheme-mixing`:
the slide's `data-theme`/`color-scheme` must match its lock `colorScheme`, and no raw hex from
the other mode's palette when the lock carries both modes).

## Deck workflow

1. Outline first: one line per slide stating its single idea. The outline is the remove
   test at deck scale; cut every slide whose absence would not hurt the argument.
2. Register slides as lock screens (deck-01-title, deck-02-problem, ...) with canvas and
   color scheme.
3. Generate slide by slide through the lock; figures follow diagram-craft.md and
   dataviz-craft.md.
4. Gate per slide (lint, self-critique, render, pixel where a reference exists), then a
   deck pass: same tokens throughout, accent used for the same job, headline grammar
   consistent, footers sequential. Every data slide also passes the out-of-context test:
   understandable by someone who missed the presentation, with its source cited, units
   and rounding consistent, sort order intentional, and outliers annotated.
5. More than one format (for example 4:5 for a phone or a social feed and 16:9 for a room):
   build every format from one source, the narrow one first, with line breaks and crops
   chosen per format, and run every gate (overflow, stub lines, a look at each slide) on
   each format. An overflow check does not see one element covering another: look at a
   contact sheet of every slide in every format.
6. Export: render each slide screen to PNG at the deck canvas; assemble in the delivery
   tool. A deck handed to people as HTML is one self-contained file: fonts, images and
   styles inlined, nothing fetched. A deck made to be shown is a deliverable, not source:
   it lives with the presentation's other files, not in the code repository it describes. The verified artifact is the HTML slide; the export is a projection of it. A deck the
   presenter paces live with motion (a press plays the next beat) takes its method and
   gates from `motion-media.md`; there too the verified artifact is the HTML.
