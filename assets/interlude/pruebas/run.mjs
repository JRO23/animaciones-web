import { chromium } from 'playwright';

const base = 'http://localhost:4791/interlude/demo/';
const pages = ['index', 'about', 'work'];
const gpu = ['channel', 'dissolve', 'dither', 'ink', 'particles', 'spiral', 'velvet'];
const issues = [];
let browser, page, passed = 0, failed = 0;
const current = () => pages.find(p => page.url() === base + p + '.html');
const next = () => pages[(pages.indexOf(current()) + 1) % pages.length];
const message = e => String(e.message ?? e).split('\n')[0];

async function report(label, test) {
  const offset = issues.length;
  let result;
  try { result = await test(); }
  catch (e) { result = { ok: false, error: message(e) }; }
  const diagnostics = issues.slice(offset);
  const ok = result.ok && diagnostics.every(([type]) => type === 'warning');
  ok ? passed++ : failed++;
  console.log(ok ? 'PASS' : 'FAIL', label, JSON.stringify({ ...result, ok, diagnostics }));
}

function installProbe() {
  const headings = { index: 'Atlas de paso', about: 'La mirada', work: 'En el terreno' };
  const layer = () => document.querySelector('.interlude');
  let run, stateObserver, created = 0;
  for (const method of ['createElement', 'createElementNS']) {
    const original = Document.prototype[method];
    Document.prototype[method] = function (...args) {
      const element = original.apply(this, args);
      if (element instanceof HTMLCanvasElement) created++;
      return element;
    };
  }
  const tasks = [];
  const collect = entries => tasks.push(...entries.filter(e => e.duration > 50));
  const observer = new PerformanceObserver(list => collect(list.getEntries()));
  observer.observe({ type: 'longtask' });
  for (const [event, key] of [['after-swap', 'swapMs'], ['page-load', 'loadMs']]) {
    document.addEventListener('interlude:' + event, ({ detail }) => {
      if (!run || detail.initial || detail.to.href !== run.href) return;
      run[key] = performance.now() - run.start;
      run.effect = detail.transition;
    });
  }
  window.probe = {
    begin(dest) {
      const el = layer();
      if (el?.dataset.state !== 'idle') throw Error('Layer was not idle at start');
      stateObserver?.disconnect();
      run = { dest, href: new URL(dest + '.html', location.href).href, start: performance.now(),
        before: created, swapMs: null, loadMs: null, idleMs: null, error: null };
      stateObserver = new MutationObserver(records => {
        if (el.dataset.state === 'idle' && records.some(r => r.oldValue !== 'idle'))
          run.idleMs = performance.now() - run.start;
      });
      stateObserver.observe(el, { attributes: true, attributeFilter: ['data-state'], attributeOldValue: true });
    },
    get run() { return run; },
    read() {
      collect(observer.takeRecords());
      const { dest, href, start, before, swapMs, loadMs, idleMs, effect, error } = run;
      const el = layer(), main = document.querySelector('main[data-interlude-root]');
      const url = location.href === href, title = document.title === headings[dest] + ' · Atlas de paso';
      const content = main?.matches('.folio-' + dest) && main.querySelector('h1')?.textContent === headings[dest];
      const idle = el?.dataset.state === 'idle' && idleMs !== null;
      const children = idle ? el.childElementCount : null;
      const canvases = idle ? document.querySelectorAll('canvas').length : null;
      const heap = idle ? performance.memory.usedJSHeapSize : null;
      const longMs = tasks.filter(t => t.startTime + t.duration > start &&
        t.startTime <= start + (Math.max(loadMs, idleMs) || Infinity)).map(t => t.duration);
      return { ok: !!(url && title && content && idle && !children && !canvases && !error &&
        swapMs !== null && loadMs !== null && Math.max(loadMs, idleMs) <= 15000),
        swapMs, loadMs, idleMs, effect, url, title, content: !!content, children, canvases,
        heap, created: created - before, longMs, scroll: scrollY, error };
    }
  };
}

async function measure(dest, action) {
  await page.evaluate(d => window.probe.begin(d), dest);
  await action();
  let timeout;
  try {
    await page.waitForFunction(() => {
      const r = window.probe.run;
      return r?.error || (r?.loadMs != null && r.idleMs != null) || (r && performance.now() - r.start >= 15000);
    }, null, { timeout: 15000, polling: 10 });
  } catch (e) { timeout = message(e); }
  const r = await page.evaluate(() => window.probe.read());
  if (timeout) Object.assign(r, { ok: false, error: timeout });
  return r;
}

async function navigate(name, dest = next(), expected = name) {
  const r = await measure(dest, () => page.evaluate(({ dest, name }) => {
    const run = window.probe.run;
    run.start = performance.now();
    window.router.navigate(dest + '.html', { transition: name }).then(done => {
      if (!done) run.error = 'navigate returned false';
    }).catch(e => { run.error = String(e); });
  }, { dest, name }));
  r.ok &&= r.effect === expected;
  return r;
}

async function rememberScroll(y) {
  const actual = await page.evaluate(y => { scrollTo(0, y); return scrollY; }, y);
  if (!actual) throw Error('Demo did not scroll');
  await page.waitForFunction(y => history.state?.__interlude?.y === y, actual, { timeout: 3000 });
  return actual;
}

try {
  browser = await chromium.launch({ headless: true, args: [
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'
  ] });
  page = await browser.newPage({ viewport: { width: 960, height: 480 } });
  page.on('console', m => {
    if (['warning', 'error'].includes(m.type())) issues.push([m.type(), m.text()]);
  });
  page.on('pageerror', e => issues.push(['pageerror', e.message]));
  page.on('response', r => { if (r.status() >= 400) issues.push(['http', r.status(), r.url()]); });
  page.on('requestfailed', r => issues.push(['requestfailed', r.failure()?.errorText, r.url()]));
  await page.addInitScript(installProbe);
  await page.goto(base + 'index.html', { waitUntil: 'domcontentloaded' });
  await page.locator('.interlude[data-state="idle"]').waitFor({ state: 'attached', timeout: 15000 });
  const names = await page.evaluate(async () => {
    window.router = await import('/interlude/interlude.js');
    return window.router.transitionNames;
  });
  for (const name of names) await report(name, () => navigate(name));

  await report('back/forward', async () => {
    const from = current(), to = next(), y1 = await rememberScroll(80);
    const setup = await navigate('none', to);
    if (!setup.ok) return setup;
    const y2 = await rememberScroll(180);
    const back = await measure(from, () => page.goBack({ timeout: 15000 }));
    const forward = await measure(to, () => page.goForward({ timeout: 15000 }));
    return { ok: back.ok && forward.ok && back.scroll === y1 && forward.scroll === y2,
      expected: [y1, y2], back, forward };
  });
  await report('rapid clicks', async () => {
    const targets = pages.filter(p => p !== current());
    let gapMs;
    const result = await measure(targets[1], async () => {
      gapMs = await page.evaluate(destinations => {
        const [first, second] = destinations.map(p => document.querySelector(`nav a[href="${p}.html"]`));
        const start = performance.now();
        first.click();
        const gap = performance.now() - start;
        second.click();
        return gap;
      }, targets);
    });
    return { ...result, ok: result.ok && gapMs < 50, gapMs, finalURL: page.url() };
  });
  await report('reduced motion', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    try {
      const r = await navigate('dither', next(), 'none');
      return { ...r, ok: r.ok && Math.max(r.loadMs, r.idleMs) < 400 && r.created === 0 };
    } finally { await page.emulateMedia({ reducedMotion: 'no-preference' }); }
  });
  await report('WebGL rounds', async () => {
    const heaps = [], failures = [];
    for (let round = 1; round <= 2; round++) {
      let last;
      for (const name of gpu) {
        last = await navigate(name);
        if (!last.ok) failures.push({ round, name, ...last });
      }
      heaps.push(last.heap);
    }
    const growthBytes = heaps.every(Number.isFinite) ? heaps[1] - heaps[0] : null;
    return { ok: !failures.length && growthBytes !== null, heaps, growthBytes, failures };
  });
} catch (e) { issues.push(['runner', message(e)]); }
finally {
  await browser?.close();
  const ok = !failed && issues.every(([type]) => type === 'warning');
  console.log(ok ? 'PASS' : 'FAIL', 'summary', JSON.stringify({ passed, failed, issues }));
  process.exitCode = ok ? 0 : 1;
}
