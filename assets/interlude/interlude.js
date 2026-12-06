/** Interlude for multi-page HTML. Load this module once in the shared document head. */
import { effects, names, register, waitFor } from './lib/effects.js';
import { isPage, pageKey, parsePage, requestPage, runScripts, syncHead, visibleMedia } from './lib/pages.js';
export { names as transitionNames, register };

const STATE = '__interlude';
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const positions = new Map();
let options, layer, live, content, entry, shown;
let active, queued, scrollTimer;
const point = () => ({ x: window.scrollX, y: window.scrollY });
const emit = (name, detail) => document.dispatchEvent(new CustomEvent('interlude:' + name, { detail }));

/**
 * @typedef {Object} TransitionContext
 * @property {HTMLElement} root Persistent overlay above the page.
 * @property {HTMLElement} content The actual outgoing or incoming content root.
 * @property {URL} from
 * @property {URL} to
 * @property {'forward'|'back'} direction
 * @property {{x:number,y:number}} origin Viewport coordinates in CSS pixels.
 * @property {HTMLAnchorElement|null} trigger
 * @property {AbortSignal} signal Lifetime of this navigation.
 * @property {Object} state Private per-run storage shared by the hooks.
 * @property {(dispose:Function)=>void} cleanup Register a per-run disposer.
 */

function makeEntry(index, via, pos = { x: 0, y: 0 }) {
  return { index, via, ...pos, id: Date.now().toString(36) + Math.random().toString(36).slice(2) };
}

function savePosition() {
  clearTimeout(scrollTimer);
  if (!entry || location.href !== shown.href || history.state?.[STATE]?.id !== entry.id) return;
  Object.assign(entry, point());
  history.replaceState({ ...history.state, [STATE]: entry }, '');
}

function remember() {
  if (!entry || (active && !active.committed) || location.href !== shown.href) return;
  positions.set(entry.id, point());
  if (positions.size > 80) positions.delete(positions.keys().next().value);
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(savePosition, 120);
}

function scrollPage(url, position) {
  options.lenis?.resize?.();
  let target = position;
  if (!target && url.hash) {
    let id = url.hash.slice(1);
    try { id = decodeURIComponent(id); } catch { /* A literal % can be an ID. */ }
    const el = document.getElementById(id) || document.getElementsByName(id)[0];
    if (el) {
      el.scrollIntoView({ behavior: 'instant', block: 'start' });
      target = point();
    }
  }
  const { x, y } = target || { x: 0, y: 0 };
  options.lenis?.scrollTo(y, { immediate: true, force: true });
  window.scrollTo({ left: x, top: y, behavior: 'instant' });
}

function candidate(node) {
  const link = node instanceof Element && node.closest('a[href]');
  if (!(link instanceof HTMLAnchorElement) || link.closest('[data-interlude="off"]') ||
      link.hasAttribute('download') || link.relList.contains('external')) return;
  const href = link.getAttribute('href').trim();
  if (!href || href.startsWith('#')) return;
  const target = link.getAttribute('target') ?? document.querySelector('base[target]')?.target;
  if (target && target.toLowerCase() !== '_self') return;
  if (link.type && !/^text\/html\b/i.test(link.type)) return;
  let url;
  try { url = new URL(link.href); } catch { return; }
  if (!isPage(url) || pageKey(url) === pageKey(shown)) return;
  return { link, url };
}

function intent(event) {
  if (active) return;
  const match = candidate(event.target);
  if (match) requestPage(match.url).catch(() => {});
}

function click(event) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.shiftKey || event.altKey) return;
  const match = candidate(event.target);
  if (!match) return;
  event.preventDefault();
  if (active) return;
  const { link, url } = match;
  const box = event.detail ? null : link.getBoundingClientRect();
  const origin = box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } :
    { x: event.clientX, y: event.clientY };
  schedule({ url, transition: link.dataset.transition, trigger: link, origin });
}

/** Preserve existing inert flags. Reapply when the swapped root is a child of body. */
function lock() {
  const changed = new Set();
  const events = new AbortController();
  const prevent = event => event.preventDefault();
  window.addEventListener('keydown', event => {
    if (!event.ctrlKey && !event.altKey && !event.metaKey &&
        [' ', 'PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
    }
  }, { signal: events.signal });
  for (const type of ['wheel', 'touchmove']) {
    window.addEventListener(type, prevent, { passive: false, signal: events.signal });
  }
  function apply() {
    for (const el of document.body.children) {
      if (el instanceof HTMLElement && el !== layer && el !== live && !el.inert) {
        el.inert = true;
        changed.add(el);
      }
    }
  }
  apply();
  return {
    apply,
    release() {
      events.abort();
      for (const el of changed) el.inert = false;
    }
  };
}

async function navigateOnce(request, run) {
  const { url, traversal, target, origin, trigger } = request;
  const { signal } = run.controller;
  const direction = traversal && target.index < entry.index ? 'back' : 'forward';
  const selected = request.transition ?? (traversal ? (direction === 'back' ? entry.via : target.via) : null) ??
    options.defaultTransition;
  const ctx = {
    from: shown, to: url, root: layer, content, direction, trigger: trigger || null,
    origin: origin || { x: innerWidth / 2, y: innerHeight / 2 },
    transition: selected, state: {}, signal
  };
  const visual = effects(ctx, motion);
  let locked;
  let finalURL = url;
  try {
    if (!traversal) savePosition();
    layer.dataset.transition = selected;
    layer.dataset.direction = direction;
    layer.dataset.state = 'leaving';
    locked = lock();
    options.lenis?.stop();
    const cover = async () => {
      await visual.load(selected);
      if (signal.aborted) return;
      await visual.play('leave');
      if (!signal.aborted) visual.covered();
    };
    const [response] = await waitFor(Promise.all([requestPage(url, signal), cover()]), signal);
    const incoming = parsePage(response.html, options.root);
    finalURL = new URL(response.url);
    finalURL.hash ||= url.hash;
    emit('before-swap', ctx);
    if (signal.aborted) return false;

    // Commit history, metadata and content synchronously, before relative URLs can be used.
    if (traversal) {
      entry = target;
      history.replaceState({ ...history.state, [STATE]: entry }, '', finalURL);
    } else {
      entry = makeEntry(entry.index + 1, selected);
      history.pushState({ [STATE]: entry }, '', finalURL);
    }
    shown = finalURL;
    syncHead(incoming.doc);
    content.replaceWith(incoming.root);
    content = ctx.content = incoming.root;
    ctx.to = finalURL;
    run.committed = true;
    locked.apply();
    const restored = traversal ? positions.get(entry.id) || entry : null;
    scrollPage(finalURL, restored);
    await visual.play('prepare');
    if (signal.aborted) return false;
    emit('after-swap', ctx);
    run.runningScripts = true;
    try { await runScripts(incoming.scripts, signal, () => run.superseded); }
    finally { run.runningScripts = false; }
    if (signal.aborted || run.superseded) return false;
    if (ctx.transition !== 'none') {
      await visibleMedia(content, signal);
      if (signal.aborted) return false;
      if (restored || finalURL.hash) scrollPage(finalURL, restored);
    }
    layer.dataset.state = 'entering';
    await waitFor(visual.play('enter'), signal);
    if (signal.aborted) return false;
  } finally {
    // Abort the sibling fetch/cover on errors, too.
    run.controller.abort();
    visual.close();
    locked?.release();
    layer.dataset.state = 'idle';
    delete layer.dataset.cover;
    delete layer.dataset.transition;
    delete layer.dataset.direction;
    options.lenis?.start();
  }
  if (!content.hasAttribute('tabindex')) content.tabIndex = -1;
  content.focus({ preventScroll: true });
  live.textContent = document.title;
  savePosition();
  emit('page-load', ctx);
  return true;
}

function start(request) {
  const run = { controller: new AbortController(), committed: false, superseded: false };
  active = run;
  run.promise = navigateOnce(request, run).catch(error => {
    if (!run.superseded) {
      console.warn('[Interlude] Native navigation', error);
      if (request.url.href === location.href) location.reload();
      else location.href = request.url.href;
    }
    return false;
  }).finally(() => {
    active = null;
    if (queued) {
      const next = queued;
      queued = null;
      start(next.request).then(next.resolve);
    }
  });
  return run.promise;
}

function schedule(request) {
  if (!active) return start(request);
  if (!request.traversal) return Promise.resolve(false);
  // The address bar already moved. Only the latest traversal may commit.
  if (queued) queued.resolve(false);
  active.superseded = true;
  // An inserted script can still evaluate after removal. Let that script finish
  // against its own root before committing the queued page.
  if (!active.runningScripts) active.controller.abort();
  return new Promise(resolve => { queued = { request, resolve }; });
}

function pop(event) {
  const url = new URL(location.href);
  const state = event.state?.[STATE];
  clearTimeout(scrollTimer);
  if (!active && pageKey(url) === pageKey(shown)) {
    if (!state || state.id === entry.id) {
      // Native hash navigation can produce a fresh entry without state.
      if (url.href === shown.href) return;
      entry = makeEntry(entry.index + 1, entry.via, point());
      history.replaceState({ ...history.state, [STATE]: entry }, '');
      shown = url;
      if (url.hash) scrollPage(url);
    } else {
      entry = state;
      shown = url;
      scrollPage(url, positions.get(entry.id) || entry);
    }
    return;
  }
  const target = state || makeEntry(entry.index - 1, options.defaultTransition);
  schedule({ url, traversal: true, target });
}

/**
 * Start once, after the root exists. Custom definitions have leave/enter, optional prepare
 * and solidCover. Hooks receive {root, content, from, to, origin, direction, signal, cleanup}.
 * @param {{root?:string,defaultTransition?:string,transitions?:Object,lenis?:Object}} config
 */
export function init(config = {}) {
  if (options) return;
  const settings = { root: 'main[data-interlude-root]', defaultTransition: 'peel', ...config };
  content = document.querySelector(settings.root);
  if (!content || content === document.body || !document.body.contains(content)) {
    throw new Error('Interlude requires a content root inside body');
  }
  for (const [name, def] of Object.entries(settings.transitions || {})) register(name, def);
  options = settings;
  layer = document.createElement('div');
  layer.className = 'interlude';
  layer.dataset.state = 'idle';
  layer.setAttribute('aria-hidden', 'true');
  live = document.createElement('div');
  live.dataset.interludeLive = '';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  live.setAttribute('aria-atomic', 'true');
  document.body.append(layer, live);
  shown = new URL(location.href);
  entry = history.state?.[STATE] || makeEntry(0, settings.defaultTransition, point());
  history.replaceState({ ...history.state, [STATE]: entry }, '');
  history.scrollRestoration = 'manual';
  document.addEventListener('click', click);
  document.addEventListener('pointerenter', intent, true);
  document.addEventListener('focusin', intent);
  window.addEventListener('scroll', remember, { passive: true });
  window.addEventListener('pagehide', savePosition);
  window.addEventListener('popstate', pop);
  window.addEventListener('hashchange', () => {
    if (!active && location.href !== shown.href) pop({ state: history.state });
  });
  emit('page-load', { content, from: shown, to: shown, initial: true, transition: 'none' });
}

/** Navigate to a same-origin HTML page. Resolves true after reveal, false if superseded. */
export function navigate(href, { transition } = {}) {
  if (!options) throw new Error('Call init() before navigate()');
  const url = new URL(href, document.baseURI);
  if (!isPage(url) || pageKey(url) === pageKey(shown)) {
    if (url.href !== location.href) location.href = url.href;
    return Promise.resolve(false);
  }
  return schedule({ url, transition });
}
