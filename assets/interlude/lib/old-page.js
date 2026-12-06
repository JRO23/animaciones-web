import { panel } from './helpers.js';

/** Marks the copy in the layer, so `enter` can find it again. */
const MARK = 'data-old-page';

/** CSS properties a hovered element keeps in the copy: the copy can't be hovered. */
const HOVER = [
  'transform',
  'translate',
  'scale',
  'rotate',
  'opacity',
  'color',
  'background-color',
  'text-decoration-color',
];

/** Computed styles a stand-in takes over, so it sits where the original did. */
const PLACE = [
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'z-index',
  'float',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'grid-row-start',
  'grid-row-end',
  'grid-column-start',
  'grid-column-end',
  'align-self',
  'justify-self',
  'vertical-align',
  'border-radius',
  'transform',
];

/**
 * `<body>`'s layout, given to the copy: a body that's a flex column (to keep
 * the footer at the bottom, say) would otherwise lay its copy out differently.
 */
const LAYOUT = [
  'display',
  'flex-direction',
  'flex-wrap',
  'justify-content',
  'align-items',
  'align-content',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'min-height',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
];

/**
 * Puts a still copy of the page in the layer, on a full-screen panel in the
 * page's colour, and returns that panel. Call it in `leave`, before anything
 * moves; animate the panel (or what's in it) as you like.
 */
export function keepOldPage(context) {
  const snapshot = copyPage(context);
  const kept = panel(context, { style: { background: pageColor(), overflow: 'hidden' } });
  kept.setAttribute(MARK, '');
  kept.append(snapshot);
  return kept;
}

/** Retrieve the outgoing snapshot during reveal. */
export const oldPage = (context) =>
  context.root.querySelector(`[${MARK}]`);

/**
 * The page's blocks: the children of `<body>` (header, main, footer…), not the
 * layer, nor `fixed` ones like a skip link or a loader, which stay put on screen.
 * `absolute` ones are blocks too (a header laid over a hero): in the copy, they
 * land where they were. What's copied, and what a transition moves to move the
 * whole real page.
 */
export function pageBlocks(context) {
  return [...document.body.children].filter((el) => {
    if (!(el instanceof HTMLElement) || el.contains(context.root) || el.matches('script, style, link, [data-interlude-live]')) return false;
    return getComputedStyle(el).position !== 'fixed';
  });
}

/** The page's background colour: `<body>`'s, or `<html>`'s if the body has none. */
export function pageColor() {
  const transparent = (color) => color === 'transparent' || color === 'rgba(0, 0, 0, 0)';
  for (const el of [document.body, document.documentElement]) {
    const color = getComputedStyle(el).backgroundColor;
    if (!transparent(color)) return color;
  }
  return '#fff';
}

/** Read the live layout once. Multi-piece effects clone the detached template. */
export function copyPage(context) {
  const repeated = context.transition === 'slices' || context.transition === 'tear';
  let capture = context.state.snapshot;
  if (!capture || capture.content !== context.content) {
    capture = capturePage(context);
    if (repeated) context.state.snapshot = capture;
  }
  const { template, scrolled } = capture;
  const copy = repeated ? template.cloneNode(true) : template;
  if (repeated) {
    const originals = template.querySelectorAll('canvas');
    copy.querySelectorAll('canvas').forEach((canvas, i) => {
      if (canvas.width && canvas.height) canvas.getContext('2d')?.drawImage(originals[i], 0, 0);
    });
  }
  if (scrolled.length) {
    const elements = copy.querySelectorAll('[data-interlude-scroll-copy]');
    const frame = requestAnimationFrame(() => {
      elements.forEach((el, i) => el.scrollTo(scrolled[i][1], scrolled[i][2]));
    });
    context.cleanup(() => cancelAnimationFrame(frame));
  }
  return copy;
}

function capturePage(context) {
  const copy = document.createElement('div');
  // <body>'s classes and data attributes: after the swap, <body> is the new
  // page's, and styles hung on the old one's would no longer reach the copy…
  for (const { name, value } of document.body.attributes) {
    if (name === 'class' || name.startsWith('data-')) copy.setAttribute(name, value);
  }
  // …and its layout, so the blocks sit where they do on the page.
  const body = getComputedStyle(document.body);
  for (const property of LAYOUT) copy.style.setProperty(property, body.getPropertyValue(property));
  const scrolled = [];
  for (const el of pageBlocks(context)) {
    const still = copyNode(el, scrolled);
    if (still) copy.append(still);
  }
  for (const [el] of scrolled) el.setAttribute('data-interlude-scroll-copy', '');
  const rect = document.body.getBoundingClientRect();
  copy.inert = true; // nothing in it can be clicked, focused or read out
  Object.assign(copy.style, {
    position: 'absolute',
    top: rect.top + 'px',
    left: rect.left + 'px',
    width: rect.width + 'px',
    boxSizing: 'border-box',
  });
  return { template: copy, scrolled, content: context.content };
}

/**
 * A still copy of a node and everything in it, or `null` for what isn't seen
 * (scripts, templates). Copies of scrolled elements are added to `scrolled`.
 */
function copyNode(node, scrolled) {
  if (!(node instanceof Element)) return node.cloneNode(); // text and comments
  if (node.matches('script, template, style, link, base')) return null;
  if (node.matches('picture > source') && node.parentElement.querySelector('img')?.currentSrc) return null;
  // A video or a canvas: the frame on screen now, painted once.
  if (node instanceof HTMLVideoElement || node instanceof HTMLCanvasElement) return frameOf(node);
  // Would load or play again: an empty box of the same size instead.
  if (node instanceof HTMLElement && node.matches('iframe, audio, embed, object')) {
    return standIn(node, 'div');
  }

  // A custom element the page has defined (an Astro island, a web component)
  // would start up again: a plain one in its place. The rest: the element alone,
  // without its children, which are copied the same way below.
  const copy = node.localName.includes('-') || node.hasAttribute('is') ? plain(node) : node.cloneNode();
  for (const attr of [...copy.attributes]) {
    if (/^on/i.test(attr.name) || attr.name === 'autofocus') copy.removeAttribute(attr.name);
  }
  copy.removeAttribute('name');
  copy.removeAttribute('id'); // the page's ids stay unique
  copy.removeAttribute('data-entrance'); // the entrance would animate it
  if (copy instanceof HTMLImageElement) {
    if (node.currentSrc) {
      copy.removeAttribute('srcset');
      copy.src = node.currentSrc;
    } else if (node.hasAttribute('src')) copy.src = node.src;
    copy.decoding = 'async';
  }
  // Hovered (the link just clicked, say): keep its hover look, or it would jump back.
  if (node.matches(':hover') && copy instanceof HTMLElement) {
    const computed = getComputedStyle(node);
    for (const property of HOVER) {
      copy.style.setProperty(property, computed.getPropertyValue(property));
    }
  }
  if (node.scrollLeft || node.scrollTop) scrolled.push([copy, node.scrollLeft, node.scrollTop]);
  for (const child of node.childNodes) {
    const childCopy = copyNode(child, scrolled);
    if (childCopy) copy.append(childCopy);
  }
  if (node instanceof HTMLSelectElement) {
    for (let i = 0; i < node.options.length; i++) {
      copy.options[i].defaultSelected = node.options[i].selected;
      copy.options[i].selected = node.options[i].selected;
    }
  }
  return copy;
}

/** A div in place of a custom element: its attributes, and the same display. */
function plain(el) {
  const div = document.createElement('div');
  for (const { name, value } of el.attributes) div.setAttribute(name, value);
  div.style.display = getComputedStyle(el).display;
  return div;
}

/** An element of another kind in `el`'s place: its classes, its place in the layout, its size. */
function standIn(el, tag) {
  const stand = document.createElement(tag);
  stand.className = el.className;
  const computed = getComputedStyle(el);
  for (const property of PLACE) {
    stand.style.setProperty(property, computed.getPropertyValue(property));
  }
  Object.assign(stand.style, {
    // An inline div would ignore its size.
    display: computed.display === 'inline' ? 'inline-block' : computed.display,
    width: `${el.offsetWidth}px`,
    height: `${el.offsetHeight}px`,
    flex: 'none',
    boxSizing: 'border-box',
  });
  return stand;
}

/** A canvas in a video's or a canvas's place, painted with what it shows now. */
function frameOf(el) {
  const frame = standIn(el, 'canvas');
  const scale = Math.min(window.devicePixelRatio, 2); // sharp on high-density screens
  frame.width = Math.round(el.offsetWidth * scale);
  frame.height = Math.round(el.offsetHeight * scale);
  const [w, h] =
    el instanceof HTMLVideoElement ? [el.videoWidth, el.videoHeight] : [el.width, el.height];
  if (!w || !h || !frame.width || !frame.height) return frame; // nothing to paint yet

  // Fitted the way the CSS fits it: `cover` fills and crops, `contain` fits it
  // whole, anything else stretches it.
  const fit = getComputedStyle(el).objectFit;
  const fill = Math.max(frame.width / w, frame.height / h);
  const whole = Math.min(frame.width / w, frame.height / h);
  const [dw, dh] =
    fit === 'cover'
      ? [w * fill, h * fill]
      : fit === 'contain'
        ? [w * whole, h * whole]
        : [frame.width, frame.height];
  try {
    frame.getContext('2d')?.drawImage(el, (frame.width - dw) / 2, (frame.height - dh) / 2, dw, dh);
  } catch {
    // Not drawable (a lost WebGL context, say): left blank.
  }
  return frame;
}
