import { gsap } from 'gsap';

export const names = Object.freeze([
  'carousel', 'channel', 'circle', 'columns', 'corner', 'cube', 'curtain', 'dissolve',
  'dither', 'frame', 'ink', 'particles', 'peel', 'slices', 'slide-over', 'spiral',
  'stack', 'tear', 'typewriter', 'velvet', 'wipe'
]);

const gpuNames = new Set(['channel', 'dissolve', 'dither', 'ink', 'particles', 'spiral', 'velvet']);
const custom = new Map();

/** Register an object with leave(context) and enter(context) hooks. */
export function register(name, def) {
  if (!name || name === 'none' || typeof def?.leave !== 'function' || typeof def.enter !== 'function') {
    throw new TypeError('A transition needs a name, leave() and enter()');
  }
  custom.set(name, def);
}

/** A killed GSAP animation need never resolve its .then(). Release the waiter on abort. */
export function waitFor(value, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason || new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve(value).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    if (signal.aborted) abort();
  });
}

const fade = {
  leave: ctx => fadePanel(ctx, [0, 1]),
  enter: ctx => fadePanel(ctx, [1, 0])
};

function fadePanel(ctx, opacity) {
  const el = document.createElement('div');
  el.className = 'interlude__panel';
  ctx.root.replaceChildren(el);
  const animation = el.animate({ opacity }, { duration: 150, fill: 'forwards' });
  ctx.cleanup(() => animation.cancel());
  return animation.finished;
}

/** Owns only effects created by this navigation. Page-owned GSAP work stays independent. */
export function effects(ctx, motion) {
  let scope = gsap.context(() => {});
  let phase = new AbortController();
  let cleaners = [];
  let def;
  let degraded = false;
  let closed = false;

  ctx.cleanup = callback => cleaners.push(callback);
  function release() {
    phase.abort();
    scope.revert();
    for (const clean of cleaners.splice(0).reverse()) clean();
    ctx.root.replaceChildren();
    ctx.state = {};
  }

  function switchTo(next) {
    if (closed || (degraded && def === next)) return;
    degraded = true;
    release();
    phase = new AbortController();
    scope = gsap.context(() => {});
    def = next;
    ctx.transition = def ? 'fade' : 'none';
    ctx.root.dataset.transition = ctx.transition;
    ctx.root.dataset.cover = 'solid';
  }
  ctx.fallback = () => switchTo(motion.matches ? null : fade);
  const onMotion = () => { if (motion.matches) switchTo(null); };
  motion.addEventListener('change', onMotion);

  async function load(name) {
    if (motion.matches || name === 'none') { switchTo(null); return; }
    if (custom.has(name)) { def = custom.get(name); return; }
    if (!names.includes(name)) throw new RangeError('Unknown transition: ' + name);
    if (gpuNames.has(name)) {
      const { acquireGPU } = await import('./webgl.js');
      if (closed || degraded || ctx.signal.aborted) return;
      ctx.gpu = await acquireGPU();
      if (closed || degraded || ctx.signal.aborted) return;
      if (!ctx.gpu) { ctx.fallback(); return; }
    }
    const module = await import('../transitions/' + name + '.js');
    if (!closed && !degraded) def = module.default;
  }

  async function play(hook) {
    // Device loss or a preference change can replace the effect during either phase.
    while (!closed && def?.[hook]) {
      const signal = phase.signal;
      let result;
      scope.add(() => { result = def[hook](ctx); });
      try { await waitFor(result, signal); return; }
      catch (error) { if (!signal.aborted || closed) throw error; }
    }
  }

  return {
    load, play,
    covered() {
      const solid = def?.solidCover !== false;
      ctx.root.dataset.cover = solid && def ? 'solid' : 'custom';
      if (solid) ctx.root.replaceChildren();
      ctx.root.dataset.state = 'covered';
    },
    close() {
      closed = true;
      motion.removeEventListener('change', onMotion);
      release();
    }
  };
}
