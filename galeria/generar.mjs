import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { demoMarker, demoPage } from './demo.mjs';

const here = new URL('../', import.meta.url);
const path = name => new URL(name, here);
const groups = ['Recetas', 'Texto letra a letra', 'Transiciones entre páginas'];
const order = new Intl.Collator('es', { numeric: true });
const sorted = entries => entries.sort((a, b) => order.compare(a.titulo, b.titulo));
const key = value => value.toLowerCase().replace(/[\s_-]/g, '');

async function files(dir, extension) {
  return (await readdir(path(dir), { withFileTypes: true }))
    .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith(extension))
    .map(entry => entry.name);
}

function catalog(markdown) {
  const recipes = new Map(), effects = new Map();
  let category, effectTable = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith('## ')) category = line.slice(3).trim();
    if (!line.startsWith('|')) { effectTable = false; continue; }
    const recipe = line.match(/\]\(\.\.\/assets\/recetas\/([^)/]+\.html)\)/i);
    if (recipe) recipes.set(recipe[1], category);
    const [title, description, use] = line.slice(1).split('|').map(cell => cell.trim());
    if (description === 'Qué se ve') effectTable = true;
    else if (effectTable && !/^[-:]+$/.test(title)) {
      effects.set(key(title), { titulo:title, descripcion:description, uso:use });
    }
  }
  return { recipes, effects };
}

async function inspect(dir, filename) {
  const archivo = dir + encodeURIComponent(filename);
  const [source, info] = await Promise.all([readFile(path(archivo), 'utf8'), stat(path(archivo))]);
  return { source, archivo, modificado:info.mtime.toISOString() };
}

function recipeWarning(source) {
  const scripts = [...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  const imports = Object.assign({}, ...scripts.filter(([, attrs]) => /\btype=["']importmap["']/i.test(attrs))
    .map(([, , body]) => JSON.parse(body).imports));
  const remote = specifier => /^(?:https?:|data:|\/\/)/i.test(specifier);
  for (const [, attrs, body] of scripts) {
    const src = attrs.match(/\bsrc\s*=\s*["']([^"']+)/i)?.[1];
    const moduleTag = /\btype\s*=\s*["']module["']/i.test(attrs);
    const specifiers = [...body.matchAll(/\b(?:import\s*(?:\(\s*)?|from\s*)["']([^"']+)/g)].map(m => m[1]);
    if ((moduleTag && src && !remote(src)) || specifiers.some(s => !remote(imports[s] ?? s))) {
      return 'Esta receta importa módulos locales y necesita un servidor.';
    }
    if (/\bfetch\s*\((?!\s*["'](?:https?:|data:|\/\/))/.test(body)) {
      return 'Esta receta solicita archivos en tiempo de ejecución y necesita un servidor.';
    }
  }
  return '';
}

async function scan() {
  const recipeDir = 'assets/recetas/', textDir = 'assets/caracteres/', transDir = 'assets/interlude/transitions/';
  const [markdown, htmlFiles, modules, styles, transitions, license] = await Promise.all([
    readFile(path('references/catalogo.md'), 'utf8'), files(recipeDir, '.html'),
    files(textDir + 'js/', '.js'), files(textDir + 'css/', '.css'), files(transDir, '.js'),
    readFile(path(textDir + 'LICENSE'), 'utf8')
  ]);
  const glText = modules.includes('glText.js') ? await readFile(path(textDir + 'js/glText.js'), 'utf8') : '';
  const { recipes, effects } = catalog(markdown);
  const cssByName = new Map(styles.map(name => [key(name.slice(0, -4)), name]));
  const recetas = await Promise.all(htmlFiles.filter(name => name.toLowerCase() !== 'index.html').map(async name => {
    const { source, ...meta } = await inspect(recipeDir, name);
    const comment = source.match(/<!--([\s\S]*?)-->/)?.[1] ?? '';
    const lines = comment.trim().split(/\r?\n/).map(line => line.trim());
    const field = label => lines.find(line => line.startsWith(label + ':'))?.slice(label.length + 1).trim();
    return { ...meta, titulo:lines[0] || name, descripcion:lines[1] || '', uso:field('Uso') || '',
      dependencias:field('Dependencias') || 'Sin especificar', categoria:recipes.get(name) || 'Otros', demo:meta.archivo,
      aviso:recipeWarning(source), usaCaracteres:source.includes('../caracteres/js/') };
  }));
  const caracteres = await Promise.all(modules.filter(name => name !== 'glText.js').map(async name => {
    const { source, ...meta } = await inspect(textDir + 'js/', name);
    const id = name.slice(0, -3);
    const exported = source.match(/^\s*export\s+(default\s+)?class\s+([\w$]+)/m);
    if (!exported) throw Error('Falta una clase exportada en ' + meta.archivo);
    const clase = exported[2];
    const css = cssByName.get(key(id)) ?? cssByName.get(key(clase));
    if (!css) throw Error('Falta la hoja de estilos de ' + name);
    const titulo = effects.get(key(clase))?.titulo ?? clase.replace(/([a-z])([A-Z])/g, '$1 $2');
    const deps = ['GSAP 3.13', 'SplitText'];
    if (/\bFlip\s*\./.test(source)) deps.push('Flip');
    if (/\bextends\s+GLText\b/.test(source)) deps.push('WebGL2');
    const demo = 'galeria/demos/' + encodeURIComponent(id) + '.html';
    const sheet = await readFile(path(textDir + 'css/' + encodeURIComponent(css)), 'utf8');
    await writeFile(path(demo), demoPage({ title:esc(titulo), css:sheet, source, clase, glText, license }));
    return { ...meta, demo,
      titulo, descripcion:'Animación de texto con el efecto ' + titulo + '.', uso:'Revelar un párrafo o un titular.',
      ...effects.get(key(clase)), dependencias:deps.join(' · '), categoria:'Texto' };
  }));
  const transiciones = await Promise.all(transitions.map(async name => {
    const { source, ...meta } = await inspect(transDir, name);
    return { ...meta, titulo:name.slice(0,-3), categoria:'Transiciones de página',
      dependencias:source.includes("three/") ? 'GSAP · Three.js' : 'GSAP' };
  }));
  return { recetas:sorted(recetas), caracteres:sorted(caracteres), transiciones:sorted(transiciones) };
}

const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const badge = date => `<span class="new" data-date="${esc(date)}" hidden>Nuevo</span>`;

function card(item, group, variants = []) {
  const list = variants.map(v => `<li><a href="${esc(v.archivo)}" target="_blank" rel="noopener">${esc(v.titulo)}</a> ${badge(v.modificado)}</li>`).join('');
  const showDemo = !item.aviso || !list;
  const httpOnly = item.aviso && !list ? ' data-http-only hidden' : '';
  const notice = item.aviso ? `<div class="notice"${list ? '' : ' data-file-only'}><p>${esc(item.aviso)}</p>${
    list ? '<p>Desde la raíz de la skill, ejecuta <code>npx http-server -c-1 assets</code> y abre <code>/interlude/demo/index.html</code> en la dirección que indique el servidor.</p>'
    : item.usaCaracteres ? '<a href="?grupo=1">Ver las demos de texto en esta galería</a>' : ''}</div>` : '';
  const preview = showDemo ? `<div class="preview" data-url="${esc(item.demo)}" aria-label="Vista previa de ${esc(item.titulo)}"${httpOnly}>
      <span class="rest">Vista previa en reposo</span></div>` : '';
  return `<article data-group="${group}" data-category="${esc(item.categoria)}" class="${list ? 'feature' : ''}">
    ${notice}${preview}
    <div class="info">
      <div class="meta"><span>${esc(item.categoria)}</span>${badge(item.modificado)}</div>
      <h2>${esc(item.titulo)}</h2><p class="description">${esc(item.descripcion)}</p>
      <dl><dt>Uso</dt><dd>${esc(item.uso)}</dd><dt>Dependencias</dt><dd>${esc(item.dependencias)}</dd></dl>
      ${list ? `<details open><summary>Transiciones (${variants.length})</summary><ul>${list}</ul></details>` : ''}
      <div class="actions">${showDemo ? `<a href="${esc(item.demo)}" target="_blank" rel="noopener"${httpOnly}>Abrir a pantalla completa <span aria-hidden="true">↗</span></a>` : ''}
      <a href="${esc(item.archivo)}" ${group === 0 ? 'download' : 'target="_blank" rel="noopener"'}>${group === 0 ? 'Descargar receta' : list ? 'Leer instrucciones' : 'Ver archivo'}</a>
      ${item.demoEnVivo ? `<a href="${esc(item.demoEnVivo)}" target="_blank" rel="noopener" data-http-only hidden>Ver demo en vivo</a>` : ''}</div>
    </div></article>`;
}

function gallery(data) {
  const { recetas, caracteres, transiciones } = data;
  const counts = [recetas.length, caracteres.length, transiciones.length];
  const total = counts.reduce((a, b) => a + b, 0);
  const categories = [...new Set([...recetas,...caracteres,...transiciones].map(item => item.categoria))].sort(order.compare);
  const featured = { titulo:'Interlude · Atlas de paso', categoria:'Transiciones de página',
    descripcion:'Un cuaderno fotográfico para recorrer las transiciones de Interlude en un sitio multipágina.',
    uso:'Elige una transición en la demo y sigue un enlace para verla entre dos páginas.',
    dependencias:'GSAP · Lenis · Three.js en los efectos WebGL',
    modificado:transiciones.map(v => v.modificado).sort().at(-1),
    aviso:'La demo de Interlude solo funciona con servidor porque carga la página siguiente al navegar.',
    archivo:'assets/interlude/README.md', demoEnVivo:'assets/interlude/demo/index.html' };
  return `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="data:,"><title>Galería de movimiento</title>
<style>${styles}</style></head>
<body><main>
<header class="mast"><div><p class="eyebrow">Animaciones web</p><h1>Galería de <em>movimiento</em></h1></div>
<div class="total"><strong>${total}</strong><span>animaciones</span></div></header>
<section aria-label="Filtros de la galería" class="filters">
<nav aria-label="Filtrar por grupo">${['Todas', ...groups].map((g,i) => `<button type="button" data-filter="${i-1}" aria-pressed="${i===0}">${esc(g)} <small>${[total,...counts][i]}</small></button>`).join('')}</nav>
<div class="fields"><label class="search">Buscar<input type="search" placeholder="Buscar por nombre, uso o dependencia…" id="query"></label>
<label>Categoría<select id="category"><option value="">Todas las categorías</option>${categories.map(c => `<option>${esc(c)}</option>`).join('')}</select></label></div>
</section>
<p id="results" role="status">${total} animaciones</p>
<section class="grid" aria-label="Animaciones">${recetas.map(i => card(i,0)).join('')}${caracteres.map(i => card(i,1)).join('')}${transiciones.length ? card(featured,2,transiciones) : ''}</section>
<div id="empty" hidden><p>No hay animaciones que coincidan con tu búsqueda.</p><button type="button">Limpiar filtros</button></div>
</main><script>(${client.toString()})();</script></body></html>\n`;
}

export async function generar() {
  const demos = 'galeria/demos/';
  await mkdir(path(demos), { recursive:true });
  const data = await scan();
  await writeFile(path('galeria.html'), gallery(data));
  const active = new Set(data.caracteres.map(item => item.demo));
  for (const name of await files(demos, '.html')) {
    const demo = demos + encodeURIComponent(name);
    if (!active.has(demo) && (await readFile(path(demo), 'utf8')).startsWith('<!doctype html>\n' + demoMarker)) {
      await unlink(path(demo));
    }
  }
  return { data };
}

const styles = `
:root { color-scheme:dark; --bg:#151519; --panel:#1e1e24; --line:#3b3a44; --text:#f4eff5; --muted:#c2bac9; --lime:#d4f49d; font:16px/1.5 Inter,"Segoe UI",sans-serif; background:var(--bg); color:var(--text) }
* { box-sizing:border-box } body,h1,h2,p,dl,dd { margin:0 } [hidden] { display:none!important }
main { width:min(90%,96rem); margin:auto; padding:clamp(2rem,5vw,5rem) 0 5rem }
.mast { display:flex; align-items:end; justify-content:space-between; gap:2rem; padding-bottom:2.1rem; border-bottom:1px solid var(--line) }
.eyebrow,.meta,#results,.fields label,.total span { font:600 .75rem/1.5 ui-monospace,Consolas,monospace; letter-spacing:.06em }
.eyebrow { color:var(--lime); text-transform:uppercase; margin-bottom:1rem }
h1 { font:500 clamp(2.8rem,6.1vw,6.9rem)/.99 "Segoe UI",sans-serif; letter-spacing:-.065em; text-wrap:balance }
h1 em { font-family:Georgia,serif; font-weight:400; color:#d7c7f1 }
.total { text-align:right; display:grid; color:var(--muted) }
.total strong { color:var(--lime); font:400 clamp(2.8rem,5vw,6rem)/.95 Georgia,serif; font-variant-numeric:tabular-nums }
nav,.fields,.actions { display:flex; flex-wrap:wrap; align-items:center; gap:.6rem }
.filters { margin:1.5rem 0 } button,select,input,.actions a { font:inherit; color:inherit }
button,select,.actions a { cursor:pointer }
button { background:transparent; border:1px solid var(--line); border-radius:2rem; padding:.48rem .9rem }
button[aria-pressed=true] { border-color:var(--lime); background:var(--lime); color:#17200f }
button small { margin-left:.2rem; opacity:.82; font: .75rem ui-monospace,monospace }
button:hover,select:hover,input:hover,.actions a:hover { border-color:#b7a7c9 }
:focus-visible { outline:3px solid #d7b5ff; outline-offset:3px }
.fields { gap:1rem; margin-top:1.5rem }.fields label { color:var(--muted); display:grid; gap:.4rem; min-width:0 }
.search { flex:1 1 18rem }select,input { width:100%; min-height:2.8rem; background:#212128; border:1px solid var(--line); border-radius:.5rem; padding:.55rem .8rem; font:1rem "Segoe UI",sans-serif }
input::placeholder { color:#aba4b3 }
#results { margin:1.5rem 0 .8rem; color:var(--muted) }
.grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,21rem),1fr)); gap:1.25rem; align-items:stretch }
article { min-width:0; overflow:hidden; border:1px solid var(--line); background:var(--panel); border-radius:1rem; display:flex; flex-direction:column }
.preview { width:100%; aspect-ratio:16/9; position:relative; overflow:hidden; display:grid; place-items:center; background:#29262f; color:var(--muted); border-bottom:1px solid var(--line) }
.rest { font:.78rem ui-monospace,monospace }.preview iframe { position:absolute; inset:0; width:200%; height:200%; border:0; transform:scale(.5); transform-origin:top left; background:var(--panel) }
.info { display:flex; flex:1; flex-direction:column; align-items:stretch; padding:clamp(1rem,2vw,1.55rem) }
.meta { display:flex; gap:.8rem; align-items:center; justify-content:space-between; color:#d5c5ea }
.new { color:var(--lime); background:#323d28; padding:.12rem .5rem; border-radius:2rem; font:600 .7rem/1.55 "Segoe UI",sans-serif }
h2 { font:500 clamp(1.45rem,2.3vw,2.05rem)/1.15 Georgia,serif; margin:.8rem 0 .5rem; letter-spacing:-.025em }
.description,dd { color:var(--muted) }dl { margin:1rem 0 1.4rem; font-size:.88rem }dt { font-weight:600; margin-top:.5rem }
.actions { margin-top:auto; padding-top:.9rem; border-top:1px solid var(--line); gap:.7rem 1.2rem }
a { color:var(--lime); text-underline-offset:.24em }.actions a { font-size:.87rem; font-weight:600; text-decoration:none }
.actions a:first-child { color:var(--lime) }.actions a:hover { text-decoration:underline }
.feature { grid-column:1/-1; display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); border-color:#766784 }
.notice { display:grid; align-content:center; gap:.6rem; padding:1.5rem; background:#29262f; color:#ded1eb }.notice code { overflow-wrap:anywhere }
.feature .info { background:#292530 }
details { margin-bottom:1.2rem }summary { cursor:pointer }ul { display:flex; flex-wrap:wrap; gap:.5rem; padding:0; list-style:none }
li { border:1px solid #554d5d; padding:.2rem .5rem; border-radius:.35rem; font:.82rem/1.6 ui-monospace,monospace }
#empty { padding:3rem 1rem; text-align:center; border:1px dashed var(--line); border-radius:.8rem }#empty button { margin-top:1rem }
@media(max-width:48rem) { .feature { display:flex } }
@media(max-width:36rem) { main { width:92% }.mast { gap:.6rem }.total strong { font-size:2.45rem }.fields label { width:100% }nav { gap:.4rem }nav button { font-size:.85rem } }
`;

function client() {
  if (location.protocol === 'http:' || location.protocol === 'https:') {
    document.querySelectorAll('[data-file-only]').forEach(el => { el.hidden = true; });
    document.querySelectorAll('[data-http-only]').forEach(el => { el.hidden = false; });
  }
  const $ = selector => document.querySelector(selector);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const buttons = [...document.querySelectorAll('[data-filter]')];
  const entries = [...document.querySelectorAll('article')].map(card => ({
    card, preview:card.querySelector('.preview'), details:card.querySelector('details'),
    variants:[...card.querySelectorAll('li')], text:normalize([
      card.querySelector('h2').textContent, card.querySelector('.description').textContent,
      card.querySelector('dl').textContent, card.dataset.category, card.querySelector('.actions a').getAttribute('href')
    ].join(' '))
  }));
  const query = $('#query'), category = $('#category'), empty = $('#empty');
  const params = new URLSearchParams(location.search);
  query.value = params.get('q') || '';
  category.value = params.get('categoria') || '';
  let group = buttons.find(b => b.dataset.filter === params.get('grupo'))?.dataset.filter ?? '-1';
  function normalize(value) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  }
  function unload(preview) { preview.querySelector('iframe')?.remove(); }
  function load(preview) {
    if (preview.hidden || motion.matches || document.hidden || preview.closest('article').hidden || preview.querySelector('iframe')) return;
    const frame = document.createElement('iframe');
    frame.title = preview.getAttribute('aria-label');
    frame.loading = 'lazy';
    frame.src = preview.dataset.url;
    preview.append(frame);
  }
  const observer = new IntersectionObserver(changes => {
    for (const change of changes) {
      if (change.isIntersecting) load(change.target);
      else unload(change.target);
    }
  });
  function filter() {
    const term = normalize(query.value.trim());
    let count = 0;
    for (const item of entries) {
      const { card, preview, variants, details } = item;
      const common = item.text.includes(term);
      let matches = 0;
      for (const variant of variants) {
        variant.hidden = !common && !normalize(variant.querySelector('a').textContent).includes(term);
        if (!variant.hidden) matches++;
      }
      if (details && term) details.open = matches > 0;
      const visible = (group === '-1' || group === card.dataset.group) &&
        (!category.value || category.value === card.dataset.category) && (common || matches > 0);
      card.hidden = !visible;
      if (visible) count += variants.length ? matches : 1;
      if (!preview) continue;
      if (visible && !motion.matches && !document.hidden) observer.observe(preview);
      else { observer.unobserve(preview); unload(preview); }
    }
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filter === group)));
    $('#results').textContent = count + (count === 1 ? ' animación' : ' animaciones');
    empty.hidden = count !== 0;
  }
  function change() {
    const url = new URL(location.href);
    for (const [name, value] of [['grupo', group === '-1' ? '' : group], ['q', query.value], ['categoria', category.value]]) {
      if (value) url.searchParams.set(name, value);
      else url.searchParams.delete(name);
    }
    if (location.protocol !== 'file:') history.replaceState(null, '', url);
    filter();
  }
  buttons.forEach(b => b.onclick = () => { group = b.dataset.filter; change(); });
  query.oninput = category.onchange = change;
  empty.querySelector('button').onclick = () => { group = '-1'; query.value = category.value = ''; change(); query.focus(); };
  motion.addEventListener('change', filter);
  document.addEventListener('visibilitychange', filter);
  filter();

  function markRecent() {
    const now = Date.now();
    document.querySelectorAll('[data-date]').forEach(label => {
      const age = now - Date.parse(label.dataset.date);
      label.hidden = !(age >= 0 && age < 14 * 86400000);
    });
  }
  markRecent();
}

if (import.meta.main) {
  const { data } = await generar();
  const counts = Object.values(data).map(entries => entries.length);
  console.log(`${counts[0]} recetas + ${counts[1]} efectos de texto + ${counts[2]} transiciones = ${counts.reduce((a,b) => a+b,0)} animaciones.`);
}

