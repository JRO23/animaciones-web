/**
 * Small helpers for writing transitions.
 */

export const defineTransition = (transition) => transition;

/**
 * Adds a full-screen panel (a filled layer) to the transition root and returns
 * it. Panels are cleared by the engine once a transition is over.
 */
export function panel(context, { className, style } = {}) {
  const el = document.createElement('div');
  el.className = className ? `interlude__panel ${className}` : 'interlude__panel';
  if (style) Object.assign(el.style, style);
  context.root.append(el);
  return el;
}

/** Distance from a point to the farthest corner of the viewport: a circle this big covers it. */
export function farthestCorner(x, y) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  return Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
}

/** +1 going forward, -1 going back: multiply a movement by it to mirror it on "back". */
export const sign = (context) => (context.direction === 'back' ? -1 : 1);
