# Plantillas Astro

Estos tres proyectos organizan la navegación o la composición del sitio desde Astro. Las rutas indican los originales de consulta. Para ejecutar o integrar uno, trabaja en una copia del proyecto y conserva su archivo de bloqueo y sus versiones. En las copias de interlude y atelier-north, usa Node 22.12 o superior y ejecuta `npm ci` seguido de `npm run dev`. En la tienda de Astro 3, usa `pnpm install --frozen-lockfile` y `pnpm dev`.

## interlude

**Ruta local** · `C:\Users\Josti\codrops-repos\interlude`  
**Licencia** · MIT. [Repositorio original](https://github.com/codrops/interlude)

> Para sitios HTML sin Astro usa el port `assets/interlude/` (mismas 21 transiciones, sin framework).

El layout monta `ClientRouter` y una capa persistente de transición. El controlador cubre la página, coordina el intercambio de DOM y descubre la ruta nueva. Es útil cuando varias páginas comparten una transición y algunos enlaces necesitan una distinta.

En una copia de la plantilla, conserva `src/components/Interlude.astro`, `src/lib/interlude/`, `src/transitions/` y `src/interlude.config.ts`. El componente inicializa el controlador y persiste su capa con `transition:persist="interlude"`. Escoge la transición predeterminada en la configuración o asigna otra a un enlace. El preset `curtain` viene en el proyecto.

```astro
---
// Dentro del layout compartido, en src/layouts/
import { ClientRouter } from 'astro:transitions';
import Interlude from '../components/Interlude.astro';
---
<html lang="es" transition:animate="none">
  <head><ClientRouter /></head>
  <body>
    <Interlude />
    <main><slot /></main>
    <a href="/start/" data-transition="curtain">Abrir la guía</a>
  </body>
</html>
```

## astro-shop-view-transitions

**Ruta local** · `C:\Users\Josti\codrops-repos\astro-shop-view-transitions`  
**Licencia** · MIT. [Repositorio original](https://github.com/codrops/astro-shop-view-transitions)

La tienda enlaza la tarjeta de un producto con su ficha dinámica. Astro empareja foto, título, descripción y precio mediante nombres de transición derivados del mismo slug. El proyecto clonado usa Astro 3, `ViewTransitions` y `pnpm-lock.yaml`.

```astro
---
// src/layouts/Layout.astro de la copia con Astro 3
import { ViewTransitions } from 'astro:transitions';
---
<html lang="es">
  <head><ViewTransitions /></head>
  <body><slot /></body>
</html>
```

Si integras la tienda en un proyecto que usa la API `ClientRouter`, monta `<ClientRouter />` en la cabecera compartida como en el layout anterior. Los nombres compartidos siguen vinculando la tarjeta con su ficha.

En `ProductCard.astro` y `src/pages/product/[slug]/index.astro`, usa el mismo nombre en cada pareja de elementos. En este ejemplo ambos componentes reciben o resuelven el mismo objeto `product`. El slug debe identificar una sola tarjeta por vista.

```astro
<!-- Tarjeta del listado -->
<a href={`/product/${product.slug}/`}>
  <img src={product.cover} alt={product.name} transition:name={`foto-${product.slug}`} />
  <h2 transition:name={`titulo-${product.slug}`}>{product.name}</h2>
</a>
```

```astro
<!-- Ficha del producto -->
<img src={product.cover} alt={product.name} transition:name={`foto-${product.slug}`} />
<h1 transition:name={`titulo-${product.slug}`}>{product.name}</h1>
```

## atelier-north

**Ruta local** · `C:\Users\Josti\codrops-repos\atelier-north`  
**Licencia** · sin licencia explícita: usar solo como inspiración, código reescrito. [Repositorio original](https://github.com/codrops/atelier-north)

Es una web de arquitectura de una sola página. `src/layouts/Layout.astro` reúne menú, cabecera y pie. `src/pages/index.astro` compone las secciones. `src/scripts/global.js` coordina GSAP, Lenis, la cabecera y los enlaces a anclas. Su navegación original ocurre dentro de la portada.

Para trasladar esa idea a un portafolio con rutas propias, crea un layout con `ClientRouter`. Este ejemplo independiente anima un título al llegar a cada página y cancela la animación antes del siguiente intercambio de DOM. Marca el título deseado con `data-entrada`.

```astro
---
import { ClientRouter } from 'astro:transitions';
---
<html lang="es">
  <head><ClientRouter /></head>
  <body>
    <main><slot /></main>
    <script>
      let entrada: Animation | undefined;
      document.addEventListener('astro:before-swap', () => entrada?.cancel());
      document.addEventListener('astro:page-load', () => {
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        entrada = document.querySelector('[data-entrada]')?.animate(
          [{ opacity: 0, transform: 'translateY(.5em)' }, { opacity: 1, transform: 'none' }],
          { duration: 450, easing: 'ease-out' }
        );
      });
    </script>
  </body>
</html>
```
