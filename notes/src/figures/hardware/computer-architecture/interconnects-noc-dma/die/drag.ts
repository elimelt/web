// Moving the controllers, by pointer or arrow keys. A controller goes to the
// tile under the pointer unless another one stands there.
import { part } from "#lib/figure.ts";
import { label, nearest, place } from "./draw.ts";
import { step, tile } from "./model.ts";

export interface Board {
  readonly controllers: number[];
  set(controllers: number[]): void;
}

export function board(root: HTMLElement, start: number[], changed: () => void): Board {
  const die = part(root, "die");
  const buttons = [...die.querySelectorAll<HTMLButtonElement>(".nd-mc")];
  let now = start;
  let held = -1;

  const set = (next: number[]) => {
    now = next;
    buttons.forEach((b, i) => {
      b.style.cssText = place(now[i]);
      b.setAttribute("aria-label", label(now[i], i));
      b.classList.toggle("nd-held", i === held);
    });
    changed();
  };
  const index = (event: Event) => Number((event.target as Element).closest<HTMLElement>(".nd-mc")?.dataset.i ?? -1);

  die.addEventListener("pointerdown", (event) => {
    held = event.button ? -1 : index(event);
    if (held < 0) return;
    event.preventDefault();
    buttons[held].focus({ preventScroll: true });
    buttons[held].setPointerCapture(event.pointerId);
    set(now);
  });
  die.addEventListener("pointermove", (event) => {
    if (held < 0) return;
    const box = die.getBoundingClientRect();
    const t = tile(nearest((event.clientX - box.left) / box.width), nearest((event.clientY - box.top) / box.height));
    if (!now.includes(t)) set(now.with(held, t));
  });
  const drop = () => {
    if (held < 0) return;
    held = -1;
    set(now);
  };
  die.addEventListener("pointerup", drop);
  die.addEventListener("pointercancel", drop);
  die.addEventListener("keydown", (event) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    const i = index(event);
    if (!d || i < 0) return;
    event.preventDefault();
    set(step(now, i, d[0], d[1]));
  });
  return {
    get controllers() {
      return now;
    },
    set,
  };
}
