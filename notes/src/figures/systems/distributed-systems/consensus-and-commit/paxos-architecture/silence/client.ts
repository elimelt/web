// Browser side: the two handles on P1's lane move by pointer or arrow keys.

import { define, part } from "#lib/figure.ts";
import { DEFAULT, NEVER, STEP, clamp, simulate, type Setting } from "./model.ts";
import { LAYOUTS, plot, readout, tOf } from "./render.ts";

type Which = "silent" | "wake";
const STATES: Record<string, Setting> = {
  crash: { silent: DEFAULT.silent, wake: NEVER },
  late: DEFAULT,
  intime: { silent: DEFAULT.silent, wake: 16.5 },
  worst: { silent: 6.5, wake: NEVER },
  best: { silent: 8.5, wake: NEVER },
};

define("lease-silence", (root) => {
  const box = part(root, "plot");
  let state = clamp(DEFAULT);
  // offset: how far from the handle, in seconds, the pointer took hold, so that a label can be pulled too.
  let drag: { which: Which; layout: string; offset: number } | null = null;

  const timeAt = (name: string, clientX: number): number | null => {
    const L = LAYOUTS.find((l) => l.name === name)!;
    const r = box.querySelector(`[data-layout="${name}"]`)!.getBoundingClientRect();
    return r.width ? tOf(L, ((clientX - r.left) * L.w) / r.width) : null;
  };
  const draw = () => {
    const active = document.activeElement?.closest<SVGElement>("lease-silence [data-handle]");
    const focus = active && root.contains(active) ? [active.dataset.handle, active.closest("svg")!.dataset.layout] : null;
    const run = simulate(state);
    box.innerHTML = plot(run, true);
    const text = readout(run);
    const read = part(root, "read");
    if (read.textContent !== text) read.textContent = text;
    if (focus) box.querySelector<SVGElement>(`[data-layout="${focus[1]}"] [data-handle="${focus[0]}"]`)?.focus();
  };
  const set = (which: Which, t: number) => {
    const next = clamp({ ...state, [which]: t });
    if (next.silent === state.silent && next.wake === state.wake) return;
    state = next;
    draw();
  };

  root.classList.add("live");
  draw();
  box.addEventListener("pointerdown", (event) => {
    const el = (event.target as Element).closest<SVGElement>("[data-handle]");
    if (!el || event.button) return;
    event.preventDefault();
    const which = el.dataset.handle as Which;
    const layout = el.closest("svg")!.dataset.layout!;
    drag = { which, layout, offset: (timeAt(layout, event.clientX) ?? state[which]) - state[which] };
    box.setPointerCapture(event.pointerId);
    el.focus();
  });
  box.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const t = timeAt(drag.layout, event.clientX);
    if (t !== null) set(drag.which, t - drag.offset);
  });
  for (const type of ["pointerup", "pointercancel"]) box.addEventListener(type, () => (drag = null));
  box.addEventListener("keydown", (event) => {
    const which = (event.target as Element).closest<SVGElement>("[data-handle]")?.dataset.handle as Which | undefined;
    if (!which) return;
    const step = which === "silent" ? 1 : STEP;
    const to = { ArrowLeft: state[which] - step, ArrowDown: state[which] - step, ArrowRight: state[which] + step, ArrowUp: state[which] + step, PageDown: state[which] - 5, PageUp: state[which] + 5, Home: 0, End: NEVER }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    set(which, to);
  });
  return {
    apply(name) {
      if (!STATES[name]) return;
      state = clamp(STATES[name]);
      draw();
    },
  };
});
