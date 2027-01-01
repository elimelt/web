import { define, part } from "#lib/figure.ts";
import { drawing, find, press, said, START } from "./render.ts";

define("edge-tracer", (root) => {
  let state = START;
  const go = (k: string) => {
    const e = find(k);
    if (!e) return;
    state = press(state, e);
    part(root, "drawing").innerHTML = drawing(state);
    part(root, "said").innerHTML = said(state);
    root.classList.add("walk");
  };
  const of = (e: Event) => (e.target as Element).closest<SVGGElement>("[data-edge]")?.dataset.edge;
  root.addEventListener("click", (e) => {
    const k = of(e);
    if (k) go(k);
  });
  root.addEventListener("keydown", (e) => {
    const k = of(e);
    if (!k || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    go(k);
  });
  return { apply: go };
});
