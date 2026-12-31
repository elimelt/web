import { RatFollower } from './rat-follower.js';

const CONFIG = { anchor: { x: 0.5, y: 0.0 }, size: 76, angleOffset: Math.PI / 2 };

const remember = (on: boolean) => {
  try {
    localStorage.setItem('meatGame', String(on));
  } catch {
    // Without storage the rat just starts at its place on the next page.
  }
};
const remembered = () => {
  try {
    return localStorage.getItem('meatGame') === 'true';
  } catch {
    return false;
  }
};

/** The rat on the contact list: pressed, it runs after the pointer and eats what turns up. */
export const MeatGameToggle = {
  init() {
    const toggle = document.querySelector<HTMLButtonElement>('#meat-toggle');
    if (!toggle) return;
    // The game is all motion, so without motion the rat stays a picture.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      toggle.disabled = true;
      return;
    }

    let rat: { destroy(): void } | null = null;
    const set = (on: boolean) => {
      if (on) {
        const box = toggle.getBoundingClientRect();
        rat = RatFollower.create({ ...CONFIG, start: { x: box.left + box.width / 2, y: box.top + box.height / 2 } }) ?? null;
      } else {
        rat?.destroy();
        rat = null;
      }
      toggle.setAttribute('aria-pressed', String(!!rat));
      toggle.title = rat ? 'Call the rat back' : 'Let the rat out';
    };

    if (remembered()) set(true);
    toggle.addEventListener('click', () => {
      set(!rat);
      remember(!!rat);
    });
  },
};
