export const demoMarker = '<!-- Demo generada por galeria/generar.mjs -->';

async function mount(createEffect) {
  const sample = document.querySelector('.sample');
  const original = sample.cloneNode(true);
  const replay = document.querySelector('button');
  const status = document.querySelector('#status');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  await document.fonts.ready;
  let instance;
  function update() {
    instance?.destroy();
    instance = null;
    replay.hidden = true;
    if (motion.matches) {
      status.textContent = 'Movimiento reducido activado.';
      return;
    }
    if (!window.gsap || !window.SplitText || !window.Flip) {
      status.textContent = 'Para reproducir este efecto se necesita conexión al CDN.';
      return;
    }
    gsap.registerPlugin(SplitText, Flip);
    status.textContent = '';
    try {
      instance = createEffect(sample);
      instance.play();
      replay.hidden = false;
    } catch (error) {
      instance?.destroy();
      instance = null;
      sample.replaceChildren(...original.cloneNode(true).childNodes);
      sample.removeAttribute('data-effect');
      status.textContent = 'No se pudo reproducir el efecto.';
      console.error(error);
    }
  }
  replay.onclick = () => instance?.play();
  window.addEventListener('resize', () => instance?.refresh?.());
  motion.addEventListener('change', update);
  update();
}

export function demoPage({ title, css, source, clase, glText, license }) {
  const stripExport = js => js.replace(/^export\s+(?:default\s+)?(?=class\s)/gm, '');
  // El módulo base y el del efecto definen sus propias constantes (p. ej. settings).
  const effect = stripExport(source).replace(
    /^import\s*\{\s*GLText\s*\}\s*from\s*['"]\.\/glText\.js['"];?/m,
    () => `const GLText = (() => {\n${stripExport(glText)}\nreturn GLText;\n})();`
  );
  const cdn = 'https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/';
  return `<!doctype html>
${demoMarker}
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="data:,"><title>${title}</title>
<style>
  :root { color-scheme:dark; --color-bg:#201b2c; --color-accent:#d8f99d; color:#f2eafa; background:var(--color-bg); font:16px/1.45 "Segoe UI",sans-serif }
  * { box-sizing:border-box }
  body { margin:0; min-height:100svh; display:grid; align-items:center }
  main { width:min(88%,65rem); margin:auto; padding:2rem 0 }
  header { display:flex; align-items:center; justify-content:space-between; gap:1rem; border-bottom:1px solid #595067; padding-bottom:1rem }
  h1 { margin:0; font:500 1rem/1.2 ui-monospace,monospace; color:#ded1eb }
  button { color:inherit; background:transparent; border:1px solid #80748e; border-radius:2em; padding:.5em 1em; font:inherit; cursor:pointer }
  button:hover,button:focus-visible { color:var(--color-accent); border-color:currentColor }
  .sample { margin:1em 0 .5em; font:normal clamp(1.8rem,6.5vw,5.6rem)/1.13 Georgia,serif }
  [data-line] { display:block }
  .sr { position:absolute; clip-path:inset(50%); width:1px; height:1px; overflow:hidden }
  #status { color:#cebedb; margin:0 }
  ${css}
</style></head><body><main>
<header><h1>${title}</h1><button hidden type="button">Repetir</button></header>
<p class="sr">La tinta despierta. El papel responde.</p>
<p class="sample" aria-hidden="true"><span data-line data-from="Duerme la página.">La tinta despierta.</span> <span data-line data-from="Espera el trazo.">El papel responde.</span></p>
<p id="status" role="status"></p></main>
${['gsap','SplitText','Flip'].map(name => `<script src="${cdn}${name}.min.js"></script>`).join('\n')}
<script type="module">
/* ${license.trim()} */
(${mount.toString()})(element => {
${effect.replace(/<\/script/gi, '<\\/script')}
return new ${clase}(element);
});
</script></body></html>\n`;
}
