// Browser side: nine boxes choose what each step may pick, a press on an
// order brings out the runs that end there.

import { define, enable, part } from "#lib/figure.ts";
import { ORDERS, START, parse, type Sets } from "./model.ts";
import { FIRST, drawing, verdict } from "./render.ts";

define("pb-run-tree", (root) => {
  const svg = root.querySelector("svg")!;
  const box = (k: number, j: number) => part<HTMLInputElement>(root, `s${k}${j}`);
  let chosen = FIRST;

  const sets = () => [1, 2, 3].map((k) => [1, 2, 3].filter((j) => box(k, j).checked)) as Sets;
  const draw = () => {
    svg.innerHTML = drawing(sets(), chosen);
    const text = verdict(sets());
    const out = part(root, "verdict");
    if (out.innerHTML !== text) out.innerHTML = text;
  };
  const set = (next: Sets) => {
    for (const k of [1, 2, 3]) for (const j of [1, 2, 3]) box(k, j).checked = next[k - 1].includes(j);
  };
  const choose = (order: string, focus: boolean) => {
    chosen = order;
    draw();
    if (focus) svg.querySelector<SVGElement>(`[data-order="${order}"]`)?.focus();
  };
  const orderAt = (event: Event) => (event.target as Element).closest<SVGElement>("[data-order]")?.dataset.order;

  enable(root);
  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    // A step has to pick from something.
    if (sets().some((s) => !s.length)) input.checked = true;
    draw();
  });
  svg.addEventListener("click", (event) => {
    const order = orderAt(event);
    if (order) choose(order, true);
  });
  svg.addEventListener("keydown", (event) => {
    const order = orderAt(event);
    if (!order || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    choose(order, true);
  });

  set(START);
  draw();
  return {
    /** "123 23 3": what each step may pick from. A fourth part names the order to bring out. */
    apply(state) {
      const parts = state.split(" ");
      const next = parse(parts.slice(0, 3).join(" "));
      if (next) set(next);
      if (ORDERS.includes(parts[3])) chosen = parts[3];
      draw();
    },
    target: () => svg,
  };
});
