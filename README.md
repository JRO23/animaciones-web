# Animaciones web

Skill de Claude con una biblioteca de animaciones web basadas en demos de Codrops. [Ver la galería en línea](https://jro23.github.io/animaciones-web/)

## Ver la galería en local

Haz doble clic en `galeria.html`. Para regenerar y abrir la galería en Windows, ejecuta `.\actualizar-galeria.ps1` desde PowerShell con Node.js 24 instalado.

## Añadir una animación

1. Guarda la receta como archivo HTML en la carpeta `assets/recetas/`.
2. Incluye al principio del archivo un comentario con esta cabecera.

   ```html
   <!--
   Título de la animación
   Descripción de lo que se ve.
   Uso: Cuándo usarla.
   Fuente: URL de la demo original y su licencia.
   Dependencias: Bibliotecas necesarias.
   -->
   ```

3. Ejecuta `node galeria/generar.mjs` desde la raíz, comprueba la tarjeta en la galería y haz commit y push a `main`.

## Licencias

El código derivado de demos de Codrops conserva sus avisos MIT en cada archivo. Las recetas inspiradas en ImageTrailEffects y ParticleEffectsButtons, repositorios sin licencia, son código reescrito.
