/** The router imports this module only for an active GPU transition. */
import { gsap } from 'gsap';
import {
  Color, Mesh, MeshBasicNodeMaterial, OrthographicCamera, PlaneGeometry, Scene, Vector2
} from 'three/webgpu';
import { float, fwidth, max, screenUV, select, smoothstep, step, uniform, vec2 } from 'three/tsl';

let setup;
let active;
let lost = false;

async function createRenderer() {
  const { WebGPURenderer } = await import('three/webgpu');
  const canvas = document.createElement('canvas');
  canvas.className = 'interlude__canvas';
  const renderer = new WebGPURenderer({ canvas, alpha: true, forceWebGL: true });
  function onLoss() {
    lost = true;
    active?.fallback();
  }
  canvas.addEventListener('webglcontextlost', onLoss);
  renderer.onDeviceLost = onLoss;
  try {
    await renderer.init();
    renderer.setClearColor(0, 0);
  } catch {
    canvas.removeEventListener('webglcontextlost', onLoss);
    return null;
  }
  window.addEventListener('resize', () => active?.resize(), { passive: true });
  return renderer;
}

/** One renderer per visit. A lost device stays on the CSS fallback. */
export async function acquireGPU() {
  if (lost) return null;
  setup ??= createRenderer();
  const renderer = await setup;
  return lost ? null : renderer;
}

/** Mount the same canvas above any DOM scenery. No animation loop while idle. */
export function mount(context, resizeScene, draw) {
  const gl = context.gpu;
  context.root.append(gl.domElement);
  function resize() {
    if (lost) return;
    const width = Math.max(1, context.root.clientWidth);
    const height = Math.max(1, context.root.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (gl.getPixelRatio() !== ratio) gl.setPixelRatio(ratio);
    gl.setSize(width, height, false);
    resizeScene(width, height);
    draw();
  }
  active = { resize, fallback: context.fallback };
  context.cleanup(() => {
    active = undefined;
    gl.domElement.remove();
  });
  resize();
}

export function cssColor(property, fallback = '#000', element = document.documentElement) {
  return new Color(getComputedStyle(element).getPropertyValue(property).trim() || fallback);
}

export function below(field, threshold, softness = 0) {
  const half = max(fwidth(field), float(softness)).mul(0.5);
  return float(1).sub(smoothstep(threshold.sub(half), threshold.add(half), field));
}

export const reach = (origin, aspect) => max(origin, vec2(aspect, 1).sub(origin)).length();

/** Build the original TSL graph for this run. Static covers draw only on changes. */
export function shaderCover({ shader, leave, enter, live = false }) {
  return {
    solidCover: false,
    leave(context) {
      const aspect = uniform(1);
      const origin = uniform(new Vector2());
      const progress = uniform(0);
      const reveal = uniform(0);
      const time = uniform(0);
      const color = uniform(cssColor('--interlude-color', '#111', context.root));
      const output = shader({
        position: screenUV.mul(vec2(aspect, 1)), aspect, origin, progress, reveal, time, color
      });
      const alpha = 'alpha' in output ? output.alpha : output;
      const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      material.colorNode = 'alpha' in output ? output.color : color;
      material.opacityNode = select(progress.greaterThanEqual(0.999), float(1),
        alpha.clamp(0, 1).mul(step(0.001, progress)));
      const geometry = new PlaneGeometry(2, 2);
      const scene = new Scene();
      scene.add(new Mesh(geometry, material));
      const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 2);
      camera.position.z = 1;
      const start = performance.now();
      function draw() {
        if (lost) return;
        time.value = (performance.now() - start) / 1000;
        context.gpu.render(scene, camera);
      }
      function stop() { gsap.ticker.remove(draw); }
      context.cleanup(() => {
        stop();
        geometry.dispose();
        material.dispose();
        scene.clear();
      });
      mount(context, (w, h) => {
        aspect.value = w / h;
        origin.value.set(context.origin.x / h, context.origin.y / h);
      }, draw);
      context.state.shader = { progress, reveal, draw, stop };
      return gsap.to(progress, {
        value: 1, ...leave, onUpdate: draw,
        onComplete: live ? () => gsap.ticker.add(draw) : undefined
      });
    },
    enter(context) {
      const { progress, reveal, draw, stop } = context.state.shader;
      stop();
      reveal.value = 1;
      draw();
      return gsap.to(progress, { value: 0, ...enter, onUpdate: draw });
    }
  };
}
