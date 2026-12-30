// Browser side: a button picks one of the four cuts, and each keeps its number once tried.

import { define, enable, part } from "#lib/figure.ts";
import type { Cut, Pass } from "./model.ts";
import { OPENING, answer, flowHtml, scoreHtml } from "./render.ts";

define("tensor-four-cuts", (root) => {
  let s = { ...OPENING };
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("button")];
  const passes = [...root.querySelectorAll<HTMLInputElement>('input[name="pass"]')];

  const set = (cuts: string, pass: string) => {
    const [a, b] = cuts.split(" ") as [Cut, Cut];
    s = { a, b, pass: pass as Pass, tried: s.tried.includes(cuts) ? s.tried : [...s.tried, cuts] };
    for (const el of buttons) {
      const [x, y] = el.value.split(" ") as [Cut, Cut];
      el.textContent = answer(s, x, y);
      el.setAttribute("aria-pressed", String(el.value === cuts));
    }
    for (const el of passes) el.checked = el.value === pass;
    part(root, "corner").textContent = pass;
    part(root, "flow").innerHTML = flowHtml(s);
    part(root, "score").innerHTML = scoreHtml(s);
  };
  enable(root);
  for (const el of buttons) el.addEventListener("click", () => set(el.value, s.pass));
  for (const el of passes) el.addEventListener("change", () => set(`${s.a} ${s.b}`, el.value));
  return {
    /** "columns rows forward": the cut of A, the cut of B, the pass. */
    apply(state) {
      const [a, b, pass] = state.split(" ");
      set(`${a} ${b}`, pass);
    },
  };
});
