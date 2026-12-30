// Browser side: the slider and the three measured costs set one number.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { MAX, MIN, START } from "./model.ts";
import { fromStep, toStep, view } from "./render.ts";

define("red-start-cost", (root) => {
  const input = part<HTMLInputElement>(root, "start");
  const kinds = [...root.querySelectorAll<HTMLButtonElement>("[data-kind]")];
  let start = START.create;

  const draw = eachFrame(() => {
    const v = view(start);
    for (const k of ["four", "won", "level"] as const) part<HTMLElement>(root, k).setAttribute("d", v[k]);
    for (const k of ["size", "lead", "cost"] as const) part(root, k).textContent = v[k];
    part(root, "from").style.left = v.left;
    input.setAttribute("aria-valuetext", v.spoken);
    for (const b of kinds) b.setAttribute("aria-pressed", String(START[b.dataset.kind as keyof typeof START] === start));
  });
  const set = (us: number) => {
    start = Math.min(MAX, Math.max(MIN, us));
    draw();
  };

  enable(root);
  input.addEventListener("input", () => set(fromStep(Number(input.value))));
  const jump = (us: number) => {
    set(us);
    input.value = String(toStep(us));
  };
  for (const b of kinds) b.addEventListener("click", () => jump(START[b.dataset.kind as keyof typeof START]));
  return { apply: (state) => jump(START[state as keyof typeof START] ?? Number(state)) };
});
