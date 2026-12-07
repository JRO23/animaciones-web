---
name: animaciones-web
description: Biblioteca de animaciones web listas para copiar, sacadas de los mejores demos de Codrops (GSAP + ScrollTrigger, SplitText, Flip, Lenis, SVG y Three.js) — animaciones al hacer scroll, filas y columnas en abanico, cuadrículas con doce variantes de scroll, texto que aparece letra por letra o desenfocado, secciones sticky, transiciones entre páginas, botones con efectos hover, botones magnéticos, iconos de me gusta animados (emoticonos/reacciones), cursores, hovers de imágenes, menús animados, sliders, carruseles 3D y fondos WebGL. Úsala siempre que estés creando, rediseñando o modificando una página web, landing, tienda o portafolio y quieras que se vea más premium o tenga movimiento, o cuando el usuario pida «animaciones», «efectos», «que se mueva al hacer scroll», «hover bonito», «transición», «estilo Awwwards» o «hazla más dinámica», aunque no diga «Codrops» ni «skill».
---

# Animaciones web (biblioteca Codrops)

Recetas probadas, una por archivo, en `assets/recetas/`. Cada una es un `.html` independiente con tres bloques
marcados (`<!-- HTML -->`, `/* CSS */`, `// JS`) para copiar a otra página. Usan librerías por CDN (GSAP 3.13,
que ahora es gratis con todos sus plugins; Lenis; Three.js cuando hay WebGL). Responde en español sencillo.

## Cómo usarla

1. Lee `references/catalogo.md`: tabla de efectos por categoría, para qué sirve cada uno, peso y
   combinaciones recomendadas por tipo de web (landing, tienda, portafolio, empresa).
2. Elige **pocos** efectos: 1 fuerte en el hero, 1-2 al hacer scroll y detalles de hover. Más de 3 efectos
   llamativos por página se siente recargado y pesa.
3. Abre la receta elegida y copia sus tres bloques al proyecto. Cambia el prefijo de clases si choca, ajusta
   las variables CSS (colores, tiempos) al DESIGN.md del sitio y cambia las imágenes de picsum por las reales.
4. Si el sitio ya usa GSAP o Lenis, no cargues la librería dos veces: registra solo los plugins que falten.
5. Prueba en el navegador (consola sin errores), en móvil y con `prefers-reduced-motion` activado.

Para usar un efecto de `assets/caracteres/`, copia su JS y CSS (más `js/glText.js` para WebGL), conserva LICENSE, marca las líneas con `data-line` e carga su CSS e importa la clase por HTTP (p. ej. `import {Swipe} from './swipe.js'`). Con SplitText registrado en GSAP y las fuentes listas, llama a `new Swipe(bloque).play()` (Proofread también usa Flip).

Abre [la galería de animaciones](galeria.html) con doble clic. Las demos que usan un CDN requieren conexión a internet.
Al añadir o editar una animación, ejecuta `actualizar-galeria.ps1` para regenerar y abrir la galería. También puedes
regenerarla con `node galeria/generar.mjs`. El generador lee las cabeceras de `assets/recetas/*.html`, las categorías
de `references/catalogo.md`, los efectos de `assets/caracteres/` y las transiciones de `assets/interlude/transitions/`.
Genera las demos individuales en `galeria/demos/`. La etiqueta «Nuevo» dura 14 días desde la modificación del archivo.
En línea: https://jro23.github.io/animaciones-web/ (repo público github.com/JRO23/animaciones-web). Tras regenerar,
no hace falta subir nada a mano: `sincronizar.ps1` regenera la galería, revisa que no haya secretos, hace
commit y push. Corre solo al final de cada turno de Claude Code (hook `Stop` en `~/.claude/settings.json`) y cada 30 min
(tarea de Windows «Sincronizar skill animaciones-web»), así que también sube lo que editen Codex, Antigravity o el
usuario. Registro en `sincronizar.log`. Si bloquea por un posible secreto, quítalo y vuelve a correrlo. El repo es público:
nunca subas secretos ni código de repos sin licencia copiado tal cual (solo reescrito).

**Transiciones entre páginas de un sitio HTML real:** usa `assets/interlude/` (port sin Astro de codrops/interlude,
21 efectos, probado y auditado). Lee su `README.md` (instalación, CSP de Cloudflare, Lenis/ScrollTrigger, tabla de
efectos) y su `AUDIT.md`. Las recetas `transicion-*.html` sirven para transiciones dentro de una misma página.

## Reglas que no se negocian

- Anima solo `transform`, `opacity`, `clip-path` y `filter`. Nunca `top/left/width/height` en bucle.
- Respeta `prefers-reduced-motion`: sin animación o con un fundido simple.
- Contenido visible sin JS: el texto no puede quedar oculto si falla el script (oculta con una clase que
  pone el JS, p. ej. `html.js .reveal { opacity:0 }`).
- Después de cargar imágenes o fuentes llama `ScrollTrigger.refresh()`.
- Lenis + ScrollTrigger se sincronizan así:
  ```js
  const lenis = new Lenis();
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  ```
- Efectos de hover: en táctil se degradan a un estado estático decente (`@media (hover: hover)`).
- WebGL/Three.js solo si aporta (hero o producto); carga diferida y un fondo estático de respaldo. Para 3D
  con modelos GLB usa el stack del CLAUDE.md (React Three Fiber + Drei + GSAP).
- Revisa el impacto en PageSpeed (LCP, CLS, TBT) antes de publicar; nunca animes la imagen LCP al cargar.

## Código original completo

Los 51 repos originales están clonados en `C:\Users\Josti\codrops-repos\` (si no existen, se clonan con
`git clone --depth 1 https://github.com/codrops/<Repo>.git`). Úsalos cuando la receta simplificada no baste
y necesites el detalle exacto. Casi todos son MIT; ImageTrailEffects, ParticleEffectsButtons y atelier-north
no traen licencia: tómalos solo como inspiración. Las plantillas Astro con transiciones de página están
explicadas en `references/plantillas-astro.md`.

## Skill viva

Si al usar una receta aprendes algo (un fallo, un ajuste que al usuario le gustó, un efecto nuevo de Codrops
que vale la pena), corrige la receta o el catálogo y anota la lección en
`~/.claude/skills/crear-pagina-web/references/lecciones.md`.
