import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { LENGTHS, SHOWN } from "./model.ts";
import { ACROSS, START, last, outcomes, places, room, type State } from "./render.ts";

const nearest = (length: number): number => LENGTHS.reduce((best, v, i) => (Math.abs(v - length) < Math.abs(LENGTHS[best] - length) ? i : best), 0);

define("admission-line", (root) => {
  const line = part(root, "line");
  const cut = part<HTMLInputElement>(root, "cut");
  const cost = part<HTMLButtonElement>(root, "cost");
  let state: State = { ...START };

  const draw = eachFrame(() => {
    line.innerHTML = places(state);
    part<HTMLOutputElement>(root, "room").value = room(state);
    part(root, "last").textContent = last(state);
    part(root, "out").innerHTML = outcomes(state);
  });
  const show = (next: Partial<State>) => {
    state = { ...state, ...next };
    cut.value = String(state.at);
    cut.setAttribute("aria-valuetext", room(state));
    cost.setAttribute("aria-pressed", String(state.cost !== 1));
    draw();
  };
  enable(root);
  cut.addEventListener("input", () => show({ at: Number(cut.value) }));
  cost.addEventListener("click", () => show({ cost: state.cost === 1 ? 10 : 1 }));

  // The line itself can be cut with a click or a drag.
  const point = (e: PointerEvent) => {
    const r = line.getBoundingClientRect();
    if (!r.width) return;
    const x = Math.max(0, Math.min(ACROSS - 1, Math.floor(((e.clientX - r.left) / r.width) * ACROSS)));
    const y = Math.max(0, Math.floor(((e.clientY - r.top) / r.width) * ACROSS));
    show({ at: nearest(Math.min(SHOWN, y * ACROSS + x + 1)) });
  };
  line.addEventListener("pointerdown", (e) => {
    line.setPointerCapture?.(e.pointerId);
    point(e);
  });
  line.addEventListener("pointermove", (e) => {
    if (e.buttons) point(e);
  });
  if (Number(cut.value) !== state.at) show({ at: Number(cut.value) });

  return {
    /** "100" or "100 slow" */
    apply(to) {
      const [length, slow] = to.split(" ");
      show({ at: nearest(Number(length)), cost: slow ? 10 : 1 });
    },
  };
});
