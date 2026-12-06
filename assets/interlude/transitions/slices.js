/** In staggered vertical strips, the incoming page pushes the old one offscreen. */
import { gsap } from 'gsap';
import { defineTransition, panel, sign } from '../lib/helpers.js';
import { copyPage, keepOldPage, oldPage, pageColor } from '../lib/old-page.js';

// Settings
const COLUMNS = 5; // how many columns across the screen
const COLUMNS_SMALL = 3; // on screens narrower than 768px
const PUSH = { duration: 0.9, ease: 'power3.inOut' }; // each column's push
const STAGGER = 0.08; // seconds between one column and the next
const GAP = 0; // px of the transition colour between the old and new slice: 0 for none, try 16
const FADE = { duration: 0.4, ease: 'power1.out' }; // fallback if a snapshot is unavailable

/**
 * A slice: a column-sized frame showing a copy's stretch of the page (the
 * column at 200px shows the page from 200px on). The frame is what moves, and
 * it clips to its column, so the browser only moves a column-sized picture,
 * not a whole page: ten of those would be heavy enough to flicker.
 */
function slice(copy, left, width, background) {
  const frame = document.createElement('div');
  Object.assign(frame.style, {
    position: 'absolute',
    inset: '0',
    overflow: 'hidden',
    willChange: 'transform', // ready to move before it does: no repaint on the first frame
  });
  const page = document.createElement('div');
  Object.assign(page.style, {
    position: 'absolute',
    top: '0',
    left: `${-left}px`,
    width: `${width}px`,
    height: '100%',
    background, // the copy's own blocks don't cover everything: the body's colour isn't in it
  });
  page.append(copy);
  frame.append(page);
  return frame;
}

export default defineTransition({
  name: 'slices',
  solidCover: false, // the copies do the covering

  // Nothing moves yet: the old page, cut into columns, stands in for itself
  // while the next one loads. Returning nothing, it's covered right away.
  leave(context) {
    const background = pageColor();
    const kept = keepOldPage(context); // the old page's styles, kept through the swap, and a first copy
    const firstCopy = kept.lastElementChild;
    const { clientWidth: width } = context.root;
    const count = width < 768 ? COLUMNS_SMALL : COLUMNS;
    const columnWidth = width / count;

    context.state.columns = Array.from({ length: count }, (_, i) => {
      const left = i * columnWidth;
      const box = document.createElement('div');
      Object.assign(box.style, {
        position: 'absolute',
        top: '0',
        bottom: '0',
        left: `${left}px`,
        width: `${columnWidth + 1}px`, // a hair wider, so no seams show
        overflow: 'hidden',
        // Shows in the gap, if there's one. Without, the page's colour: where
        // the two slices meet at fractions of a pixel, no dark hairline blinks.
        background: GAP > 0 ? 'var(--interlude-color)' : background,
      });
      // The first column takes the copy `keepOldPage()` made; the others get their own.
      const old = slice(i === 0 ? firstCopy : copyPage(context), left, width, background);
      box.append(old);
      kept.append(box);
      return { box, old };
    });
  },

  enter(context) {
    const { columns } = context.state;
    // No old page (a missing snapshot): just fade in.
    if (!oldPage(context) || !columns.length) {
      return gsap.fromTo(panel(context), { opacity: 1 }, { opacity: 0, ...FADE });
    }
    const { clientWidth: width, clientHeight: height } = context.root;
    const s = sign(context); // 1: up, left to right; -1: down, right to left
    const order = s > 0 ? columns : [...columns].reverse();

    const background = pageColor();
    const timeline = gsap.timeline();
    order.forEach((column, i) => {
      // The new page's slice for this column, waiting just below it (above, going back).
      const left = parseFloat(column.box.style.left);
      column.next = slice(copyPage(context), left, width);
      column.box.append(column.next);
      // The push: the old slice goes, the new one follows right behind it.
      timeline
        .to(column.old, { y: -(height + GAP) * s, ...PUSH }, i * STAGGER)
        .fromTo(column.next, { y: (height + GAP) * s }, { y: 0, ...PUSH }, i * STAGGER);
    });
    return timeline;
  },
});
