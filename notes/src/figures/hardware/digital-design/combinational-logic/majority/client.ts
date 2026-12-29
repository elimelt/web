// Browser side: the switches of all the drawings are the same three switches,
// and the table marks the row they are on.

import { define } from "#lib/figure.ts";
import { inputsOf, rowOf, type Input, type Step } from "./model.ts";
import { picture, START } from "./render.ts";

let row = START;
const listeners = new Set<() => void>();
const set = (next: number) => {
  row = next;
  for (const draw of listeners) draw();
};

define("majority-circuit", (root) => {
  const step = root.dataset.step as Step;
  const box = root.querySelector<HTMLElement>('[data-part="drawing"]')!;
  let last: "bubbled" | "nand" = "bubbled";
  const draw = () => {
    const focused = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>("majority-circuit .mj-in");
    const name = focused && root.contains(focused) ? focused.dataset.in : null;
    box.innerHTML = picture(step, inputsOf(row), last);
    if (name) box.querySelector<SVGElement>(`[data-in="${name}"]`)?.focus();
  };
  listeners.add(draw);
  const flip = (event: Event) => {
    const input = (event.target as Element).closest<HTMLElement>(".mj-in")?.dataset.in as Input | undefined;
    if (!input) return;
    event.preventDefault();
    const v = inputsOf(row);
    v[input] = v[input] ? 0 : 1;
    set(rowOf(v));
  };
  root.addEventListener("click", flip);
  root.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") flip(event);
  });
  return {
    // "110" sets A, B, C; "flip" turns all three over; "nand" redraws the last gate, and back.
    apply(state) {
      if (state === "nand") {
        last = last === "nand" ? "bubbled" : "nand";
        draw();
      } else set(state === "flip" ? 7 - row : parseInt(state, 2));
    },
  };
});

define("majority-table", (root) => {
  const rows = [...root.querySelectorAll<HTMLElement>("tr[data-row]")];
  listeners.add(() => {
    for (const r of rows) r.classList.toggle("here", Number(r.dataset.row) === row);
  });
  root.addEventListener("click", (event) => {
    const r = (event.target as Element).closest<HTMLElement>("tr[data-row]");
    if (r) set(Number(r.dataset.row));
  });
  return {};
});
