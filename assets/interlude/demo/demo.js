import Lenis from 'lenis';
import { init, transitionNames } from '../interlude.js';

const storageKey = 'atlas.transition';
let choice = 'peel';
try {
  const saved = sessionStorage.getItem(storageKey);
  if (transitionNames.includes(saved)) choice = saved;
} catch { /* Storage may be disabled. */ }

const motion = matchMedia('(prefers-reduced-motion: reduce)');
let smooth;
function updateMotion() {
  smooth?.destroy();
  smooth = motion.matches ? null : new Lenis({ autoRaf: true });
  if (document.querySelector('.interlude:not([data-state="idle"])')) smooth?.stop();
}
updateMotion();
motion.addEventListener('change', updateMotion);
init({
  defaultTransition: choice,
  lenis: {
    stop: () => smooth?.stop(),
    start: () => smooth?.start(),
    resize: () => smooth?.resize(),
    scrollTo: (y, options) => smooth?.scrollTo(y, options)
  }
});

/** Called by the marked inline module on each page, including a direct visit. */
export function mountControls() {
  const main = document.querySelector('main[data-interlude-root]');
  const select = main.querySelector('[data-choice]');
  select.replaceChildren(...transitionNames.map(name =>
    new Option(name[0].toUpperCase() + name.slice(1), name)
  ));
  select.value = choice;
  const apply = () => {
    for (const link of main.querySelectorAll('a[href]')) link.dataset.transition = select.value;
  };
  apply();
  select.onchange = () => {
    choice = select.value;
    try { sessionStorage.setItem(storageKey, choice); } catch { /* Keep the in-memory choice. */ }
    apply();
  };
}
