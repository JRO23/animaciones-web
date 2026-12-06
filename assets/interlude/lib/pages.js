/** Navigation candidates are HTML documents on this origin. Verify the MIME again after fetch. */
export function isPage(url) {
  return /^https?:$/.test(url.protocol) && url.origin === location.origin &&
    (/\.html?$/i.test(url.pathname) || !/\.[^/]+$/.test(url.pathname));
}

export const pageKey = url => url.origin + url.pathname + url.search;
const cache = new Map();
const LIMIT = 5;
const TTL = 30_000;

/** Only wait for images near the restored viewport. A slow image cannot hold the cover. */
export async function visibleMedia(root, signal) {
  const images = [...root.querySelectorAll('img')].filter(img => {
    const box = img.getBoundingClientRect();
    return box.width && box.height && box.bottom > 0 && box.top < innerHeight * 1.25 &&
      box.right > 0 && box.left < innerWidth;
  });
  let timer, finish;
  const budget = new Promise(resolve => {
    finish = resolve;
    timer = setTimeout(resolve, 600);
    signal.addEventListener('abort', resolve, { once: true });
  });
  try {
    await Promise.race([budget, Promise.allSettled([document.fonts.ready, ...images.map(img => img.decode())])]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', finish);
  }
}

/** Cache both pending and fulfilled requests. A navigation takes ownership on consumption. */
export function requestPage(url, signal) {
  const key = pageKey(url);
  let entry = cache.get(key);
  if (entry && Date.now() - entry.at >= TTL) {
    entry.controller.abort();
    cache.delete(key);
    entry = null;
  }
  if (!entry) {
    const controller = new AbortController();
    entry = { at: Date.now(), controller };
    entry.promise = fetch(key, {
      signal: controller.signal, headers: { Accept: 'text/html' }, credentials: 'same-origin'
    }).then(async response => {
      if (!response.ok || !/^text\/html(?:\s*;|$)/i.test(response.headers.get('content-type') || '') ||
          new URL(response.url).origin !== location.origin ||
          /attachment/i.test(response.headers.get('content-disposition') || '')) {
        throw new Error('Destination is not a same-origin HTML page');
      }
      return { html: await response.text(), url: response.url };
    });
    cache.set(key, entry);
    entry.promise.catch(() => { if (cache.get(key) === entry) cache.delete(key); });
    if (cache.size > LIMIT) {
      const oldest = cache.keys().next().value;
      cache.get(oldest).controller.abort();
      cache.delete(oldest);
    }
  }
  if (signal) {
    cache.delete(key);
    const abort = () => entry.controller.abort();
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    return entry.promise.finally(() => signal.removeEventListener('abort', abort));
  }
  return entry.promise;
}

/** Extract executable scripts before adoption, so only explicit opt-ins can run. */
export function parsePage(html, selector) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const root = doc.querySelector(selector);
  if (!root) throw new Error('Destination has no ' + selector);
  const scripts = [];
  for (const script of root.querySelectorAll('script')) {
    const type = script.type.trim().toLowerCase();
    if (type && type !== 'module' && !/^(application|text)\/(java|ecma)script$/.test(type)) continue;
    const slot = doc.createComment('interlude script');
    script.replaceWith(slot);
    if (script.hasAttribute('data-interlude-run') && !script.noModule) scripts.push({ script, slot });
  }
  return { doc, root, scripts };
}

let visit = 0;
/** Execute marked scripts in document order, including on a second visit to the same module. */
export async function runScripts(scripts, signal, superseded) {
  for (const { script, slot } of scripts) {
    if (signal.aborted || superseded()) return;
    const id = ++visit;
    const fresh = document.createElement('script');
    for (const { name, value } of script.attributes) fresh.setAttribute(name, value);
    fresh.nonce = script.nonce;
    fresh.async = false;
    const module = fresh.type.trim().toLowerCase() === 'module';
    if (module && fresh.hasAttribute('src')) {
      const source = new URL(fresh.getAttribute('src'), document.baseURI);
      source.searchParams.set('__interlude_visit', String(id));
      fresh.src = source.href;
    }
    fresh.textContent = script.textContent;
    if (fresh.hasAttribute('src') || module) {
      await new Promise((resolve, reject) => {
        const inline = module && !fresh.hasAttribute('src');
        const done = 'interlude:module-' + id;
        const loaded = () => finish();
        const failed = event => finish(event.error || new Error(event.message));
        function finish(error) {
          clearTimeout(timer);
          fresh.onload = fresh.onerror = null;
          signal.removeEventListener('abort', abort);
          window.removeEventListener(done, loaded);
          window.removeEventListener('error', failed);
          error ? reject(error) : resolve();
        }
        const abort = () => finish(new DOMException('Aborted', 'AbortError'));
        const timer = setTimeout(() => finish(new Error('Page script timed out')), 30_000);
        signal.addEventListener('abort', abort, { once: true });
        fresh.onload = loaded;
        fresh.onerror = () => finish(new Error('Page script failed: ' + (fresh.src || 'inline module')));
        window.addEventListener('error', failed, { once: true });
        // Inline modules have no load event. Signal after evaluation (including top-level await).
        if (inline) {
          window.addEventListener(done, loaded, { once: true });
          fresh.append('\n;window.dispatchEvent(new Event(' + JSON.stringify(done) + '));');
        }
        slot.replaceWith(fresh);
      });
    } else {
      let failure;
      const failed = event => { failure = event.error || new Error(event.message); };
      window.addEventListener('error', failed);
      try { slot.replaceWith(fresh); } finally { window.removeEventListener('error', failed); }
      if (failure) throw failure;
    }
  }
}

export function syncHead(doc) {
  const base = doc.head.querySelector('base');
  const previous = document.head.querySelector('base');
  if (base) {
    const next = document.importNode(base, false);
    if (previous) previous.replaceWith(next);
    else document.head.prepend(next);
  } else previous?.remove();
  document.title = doc.title;
  const html = document.documentElement;
  if (doc.documentElement.hasAttribute('lang')) html.lang = doc.documentElement.lang;
  else html.removeAttribute('lang');
  const selector = 'meta[name="description" i]';
  const current = document.head.querySelector(selector);
  const incoming = doc.head.querySelector(selector);
  if (incoming) {
    const meta = current || document.head.appendChild(document.createElement('meta'));
    meta.name = 'description';
    meta.content = incoming.content;
  } else current?.remove();
}
