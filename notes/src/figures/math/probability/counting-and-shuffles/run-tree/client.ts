// Browser side: nine boxes choose what each step may pick, a press on an
// order brings out the runs that end there.

import { define, enable, part } from "#lib/figure.ts";
import { ORDERS, START, parse, type Sets } from "./model.ts";
import { FIRST, drawing, picksOf, verdict } from "./render.ts";

define("pb-run-tree", (root) => {
  const svg = root.querySelector("svg")!;
  const box = (k: number, j: number) => part<HTMLInputElement>(root, `s${k}${j}`);
  let chosen = FIRST;

  const sets = () => [1, 2, 3].map((k) => [1, 2, 3].filter((j) => box(k, j).checked)) as Sets;
  const draw = () => {
    svg.innerHTML = drawing(sets(), chosen);
    say("verdict", verdict(sets()));
    say("picks", picksOf(sets(), chosen));
  };
  const say = (name: string, text: string) => {
    const out = part(root, name);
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
    const empty = sets().findIndex((s) => !s.length);
    if (empty >= 0) input.checked = true;
    draw();
    if (empty >= 0) say("verdict", `<b>Step ${empty + 1} needs at least one place.</b> Tick another before unticking this one.`);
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
