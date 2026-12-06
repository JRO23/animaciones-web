# Interlude para HTML estático

21 transiciones de Codrops para navegar entre documentos HTML. Cada URL sigue funcionando por sí sola. La demo guarda la transición elegida durante la sesión.

## Instalación

Copia `interlude/` a la carpeta pública. Para probar la demo, sirve la carpeta que contiene `interlude/` con `npx http-server -c-1 <carpeta>` y abre `/interlude/demo/index.html`. No funciona con `file://` (necesita `fetch`). Evita `npx serve` para probar: sus «clean URLs» redirigen `/demo/index.html` a `/demo` (sin barra final) y las rutas relativas (`demo.js`, `about.html`) se resuelven contra la carpeta de arriba y dan 404. En producción usa rutas absolutas (`/interlude/...`) o URLs con barra final.

Pruebas automáticas: `pruebas/run.mjs` (Playwright, servidor en el puerto 4791) recorre las 21 transiciones, atrás/adelante, clics rápidos, movimiento reducido y fugas de WebGL. Ojo: el panel de navegador integrado de Claude pausa `requestAnimationFrame` cuando está oculto y las transiciones parecen colgarse; mide con Chromium headless.

### Cloudflare y CSP (`script-src 'self'`)

Los sitios hechos con la skill `crear-pagina-web` tienen CSP estricta, que bloquea scripts inline (incluido el `<script type="importmap">`) y la CDN. Para producción:
- Descarga a `/interlude/vendor/` los módulos de gsap, three (`three.webgpu.js`, `three.tsl.js`, `three.core.js`) y lenis, y apunta el import map a esas rutas locales.
- Añade a la CSP el hash `sha256-...` del import map (el mismo texto exacto en todas las páginas) o declara el import map dentro de un HTML que ya tenga hash permitido. No uses scripts inline con `data-interlude-run`: usa módulos externos (`<script type="module" src="/js/pagina.js" data-interlude-run>`).
- Si la CSP no se puede tocar, usa solo transiciones CSS/GSAP y omite three.

Incluye el mismo CSS, mapa de importación y módulo de arranque en el `<head>` de cada página. Ajusta la ruta si instalas la carpeta en otro lugar.

```html
<link rel="stylesheet" href="/interlude/interlude.css">
<script type="importmap">
{
  "imports": {
    "gsap": "https://cdn.jsdelivr.net/npm/gsap@3.13.0/+esm",
    "three/webgpu": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.webgpu.js",
    "three/tsl": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.tsl.js",
    "lenis": "https://cdn.jsdelivr.net/npm/lenis@1.3.30/dist/lenis.mjs"
  }
}
</script>
<script type="module">
  import { init } from '/interlude/interlude.js';
  init({ defaultTransition: 'peel' });
</script>
```

Usa una raíz por página y proporciona el título, la descripción y el idioma de cada documento. Mantén las hojas de estilo compartidas en la cabecera. Los elementos situados fuera de la raíz persisten durante la visita.

```html
<main data-interlude-root>
  <h1>Colección</h1>
  <a href="/archivo.html" data-transition="ink">Abrir el archivo con tinta</a>
  <a href="/contacto.html" data-interlude="off">Contacto</a>
</main>
```

## API y ciclo de navegación

- `init({ root, defaultTransition, transitions, lenis })` instala el controlador una vez. La raíz predeterminada es `main[data-interlude-root]`. `transitions` acepta un objeto de definiciones por nombre. Para integrar Lenis, pasa la instancia que ya controla la ventana.
- `navigate(url, { transition })` devuelve una promesa. Resuelve a `true` tras revelar el destino y a `false` si la navegación se descarta o se delega al navegador. La opción `transition` es opcional. `transitionNames` contiene los 21 nombres incluidos.
- `register(nombre, { leave, enter, prepare?, solidCover? })` registra una definición. `leave(ctx)` cubre la página y `enter(ctx)` revela el destino. Cada función puede devolver una animación GSAP, una promesa o nada. `prepare(ctx)` permite preparar el contenido recién insertado. Con `solidCover: false`, los elementos creados en la capa se conservan hasta la revelación.
- `ctx.root` es la capa persistente y `ctx.content` es la raíz de contenido activa. El contexto incluye `from`, `to`, `direction`, `origin`, `trigger` y `signal`. Guarda datos entre fases en `ctx.state` y registra la liberación de recursos con `ctx.cleanup(fn)`. Crea las animaciones GSAP dentro de la llamada al hook para que el controlador las recoja.
- Un enlace con `data-transition` elige su efecto. `none` hace el cambio instantáneo. Durante una transición se descartan clics adicionales. Atrás y Adelante dan prioridad a la última entrada solicitada, restauran sus coordenadas y conservan el sentido de la transición.
- Los eventos se emiten en `document`. `interlude:before-swap` permite desmontar la página saliente. `interlude:after-swap` entrega la raíz nueva, con la URL y los metadatos actualizados. `interlude:page-load` se emite tras la revelación y el enfoque de la raíz, y también al inicializar, con `detail.initial === true`. Puedes leer la raíz en `event.detail.content`.

## Scripts de página, Lenis y ScrollTrigger

Marca con `data-interlude-run` los scripts clásicos o de módulo dentro de la raíz que deben ejecutarse en cada visita. Se ejecutan en orden antes de la revelación. Un módulo externo marcado recibe el parámetro `__interlude_visit` para volver a evaluar su código de entrada. Sus importaciones normales siguen en la caché del navegador.

```html
<script type="module" data-interlude-run>
  import { montarGaleria } from '/js/galeria.js';
  montarGaleria(document.querySelector('main[data-interlude-root]'));
</script>
```

En el arranque compartido, registra los eventos antes de llamar a `init`. Si el sitio ya usa ScrollTrigger y todos sus triggers pertenecen a la página, puedes gestionarlos así. Con triggers persistentes, conserva y desmonta solo los de la raíz saliente.

```js
document.addEventListener('interlude:before-swap', () => {
  ScrollTrigger.getAll().forEach(trigger => trigger.kill());
});
document.addEventListener('interlude:page-load', () => ScrollTrigger.refresh());
lenis.on('scroll', ScrollTrigger.update);
init({ lenis, defaultTransition: 'curtain' });
```

Mantén una instancia de Lenis y un solo reloj de animación. El controlador pausa Lenis al salir, actualiza sus dimensiones, sincroniza la posición con `scrollTo(y, { immediate: true, force: true })` y lo reanuda al terminar. El destino habitual es el inicio. Un fragmento busca su ancla y el historial usa la posición guardada.

## Movimiento y rendimiento

- Con `prefers-reduced-motion: reduce` se intercambia el contenido sin animación ni carga de three.js. Si se activa a mitad de un efecto, se limpia la animación. Al llegar, el foco pasa a la raíz y una región `aria-live` anuncia el título.
- Al pasar el puntero o enfocar un enlace interno se solicita solo su HTML. La caché comparte peticiones en curso, admite cinco destinos y caduca a los 30 segundos. La descarga y la cobertura se solapan. La espera por imágenes visibles y fuentes está limitada a 600 ms en una transición animada.
- Los módulos de efectos se importan bajo demanda. Los siete efectos GPU usan el backend WebGL 2 de three.js, un único lienzo y un DPR máximo de 2. Se liberan las geometrías, los materiales y los bucles de cada ejecución. Un contexto perdido activa un fundido de 150 ms. Los errores de navegación devuelven el control al navegador.
- Las copias de página son inertes. Los vídeos y lienzos se congelan en un fotograma cuando son legibles. Los componentes con shadow DOM y los estilos dependientes de IDs pueden diferir en una copia. Ajusta `--interlude-color`, `--red` y `--color-accent` para adaptar los colores.

## Transiciones

Coste orientativo según la cantidad de copias, las operaciones por píxel y el tamaño del DOM. No son tiempos medidos.

| Nombre | Tipo | Coste | Cuándo usarla |
| --- | --- | --- | --- |
| carousel | CSS/GSAP | Alto | Recorrer un índice de páginas como una tira de tarjetas |
| channel | WebGL + GSAP | Alto | Cambios con interferencias y saltos de señal |
| circle | CSS/GSAP | Medio | Conectar el punto del clic con el contenido nuevo |
| columns | CSS/GSAP | Bajo | Separar secciones con barras verticales |
| corner | CSS/GSAP | Medio | Abrir una composición desde la esquina superior |
| cube | CSS/GSAP | Alto | Pasar entre dos vistas con una rotación en 3D |
| curtain | CSS/GSAP | Bajo | Cambiar de capítulo con un panel vertical |
| dissolve | WebGL | Alto | Fundir imágenes con bordes incandescentes |
| dither | WebGL | Medio | Conseguir un cambio gráfico de aspecto tramado |
| frame | CSS/GSAP | Medio | Introducir una fotografía desde el centro |
| ink | WebGL | Medio–alto | Extender una mancha desde el punto de entrada |
| particles | WebGL + GSAP | Alto | Formar el nombre «Interlude» con partículas |
| peel | CSS/GSAP | Medio | Pasar una hoja en un catálogo |
| slices | CSS/GSAP | Alto | Desplazar galerías en columnas escalonadas |
| slide-over | CSS/GSAP | Medio | Superponer fichas y retroceder por ellas |
| spiral | WebGL | Alto | Abrir una sección con una espiral luminosa |
| stack | CSS/GSAP | Medio | Apilar una ficha sobre la anterior |
| tear | CSS/GSAP | Alto | Separar la página en dos bordes de papel |
| typewriter | CSS/GSAP | Medio–alto | Introducir una sección tipográfica |
| velvet | WebGL | Alto | Abrir y cerrar un telón con pliegues |
| wipe | CSS/GSAP | Bajo | Recorrer una secuencia horizontal |

## Licencia de Interlude

MIT License

Copyright (c) 2026 Codrops

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
