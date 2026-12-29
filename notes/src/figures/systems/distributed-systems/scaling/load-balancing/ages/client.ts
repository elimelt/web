// Browser side: two sliders, or a finger on the curve, choose a run. The curve
// was computed beforehand; the servers are simulated here.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { AGES, COMPARE, START, WIDTH, ageText, compareText, curves, nearest, servers, verdict } from "./render.ts";

define("lb-ages", (root) => {
  const compare = part<HTMLInputElement>(root, "compare");
  const age = part<HTMLInputElement>(root, "age");
  const plot = part(root, "curves");
  const state = { ...START };
  let view = "curves";

  const draw = eachFrame(() => {
    plot.innerHTML = curves(state);
    part(root, "servers").innerHTML = servers(state);
    part(root, "verdict").innerHTML = verdict(state);
    compare.value = String(state.compare);
    age.value = String(state.age);
    const c = compareText(state.compare);
    const a = ageText(state.age);
    compare.setAttribute("aria-valuetext", c);
    age.setAttribute("aria-valuetext", a);
    part(root, "compare-out").textContent = c;
    part(root, "age-out").textContent = a;
  });
  const set = (next: Partial<typeof state>) => {
    if ((next.compare ?? state.compare) === state.compare && (next.age ?? state.age) === state.age) return;
    Object.assign(state, next);
    draw();
  };
  const drag = (event: PointerEvent) => {
    const box = plot.getBoundingClientRect();
    if (box.width) set({ compare: nearest(((event.clientX - box.left) / box.width) * WIDTH) });
  };

  enable(root);
  compare.addEventListener("input", () => set({ compare: Number(compare.value) }));
  age.addEventListener("input", () => set({ age: Number(age.value) }));
  plot.addEventListener("pointerdown", (event) => {
    plot.setPointerCapture(event.pointerId);
    drag(event);
  });
  plot.addEventListener("pointermove", (event) => {
    if (event.buttons) drag(event);
  });
  return {
    /** "servers compared, time between copies, half to look at", as in "2,10,servers". */
    apply(to) {
      const [d, a, half] = to.split(",");
      set({ compare: COMPARE.indexOf(Number(d)), age: AGES.indexOf(Number(a)) });
      view = half;
    },
    target: () => part(root, view).parentElement,
  };
});
