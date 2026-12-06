/** Shrink and darken a page-sized card as a rounded sheet moves over it. */
import { gsap } from 'gsap';
import { defineTransition, panel } from '../lib/helpers.js';
import { keepOldPage, pageColor } from '../lib/old-page.js';

// Settings
const SCALE = 0.9; // how small the page gets as it steps back
const RADIUS = 0; // px, the card's and the sheet's corners
const DIM = 0.5; // how dark the card gets, from 0 (not at all) to 1 (black)
const SHRINK = { duration: 1.4, ease: 'expo.inOut' }; // the page shrinking and darkening
const SHEET = { duration: 1.4, ease: 'expo.inOut' }; // the sheet sliding up
const SHEET_START = 0; // seconds after the shrink starts
const ENTER = { duration: 0.6, ease: 'expo.out' }; // the sheet fading on the next page

export default defineTransition({
  name: 'stack',
  solidCover: false, // the sheet does the covering

  leave(context) {
    // Four panels, back to front: the dark backdrop the card steps back onto…
    panel(context);
    // …the card: a still copy of the page…
    const card = keepOldPage(context);
    // …a dark film over the copy, inside the card, that fades in to darken it…
    const dim = panel(context, { style: { opacity: '0' } });
    card.append(dim);
    // …and the sheet, the page's colour, that covers it all.
    const sheet = panel(context, { style: { background: pageColor() } });

    return (
      gsap
        .timeline()
        // The last number of each step is when it starts, in seconds into the timeline.
        .to(card, { scale: SCALE, borderRadius: RADIUS, ...SHRINK }, 0)
        .to(dim, { opacity: DIM, ...SHRINK }, 0)
        // From below the screen, its corners flattening as it lands.
        .fromTo(
          sheet,
          { yPercent: 100, borderRadius: RADIUS },
          { yPercent: 0, borderRadius: 0, ...SHEET },
          SHEET_START
        )
    );
  },

  enter(context) {
    // Keep the top sheet while releasing the card underneath it.
    const sheet = (context.root.lastElementChild) ?? panel(context);
    [...context.root.children].forEach((el) => el !== sheet && el.remove());
    // The sheet fades, and the page's entrance brings the content in (see `entrance`).
    return gsap.to(sheet, { opacity: 0, ...ENTER });
  },
});
