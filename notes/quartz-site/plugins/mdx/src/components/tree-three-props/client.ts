// Browser side of the two-out-of-three figure: chords toggle edges, by mouse
// or with the arrow keys and Space, and the lamps, the evidence and the table
// are redrawn from the model after each change.

import { analyze, EDGES, EXAMPLE, pattern } from "./model";
import { panel, svg } from "./render";
import { frameScheduler, lookup } from "../../shared/dom";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ttp");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const plot = part("plot");
  let mask = EXAMPLE;
  let focus = 0;
  const seen = new Map<number, number>(); // mask -> pattern
  const note = (m: number) => seen.set(m, pattern(analyze(m)));
  note(mask);

  const draw = (refocus: boolean) => {
    plot.innerHTML = svg(mask, focus, true);
    const counts = new Array(8).fill(0);
    for (const p of seen.values()) counts[p] += 1;
    part("panel").innerHTML = panel(mask, counts);
    if (refocus) plot.querySelector<SVGGElement>(`.ttp-edge[data-e="${focus}"]`)?.focus();
  };
  let refocusNext = false;
  const sched = frameScheduler(() => {
    draw(refocusNext);
    refocusNext = false;
  });

  const toggle = (k: number, fromKey: boolean) => {
    mask ^= 1 << k;
    focus = k;
    note(mask);
    refocusNext = fromKey || refocusNext;
    sched.schedule();
  };

  const onClick = (event: MouseEvent) => {
    const edge = (event.target as Element).closest(".ttp-edge");
    if (edge) toggle(Number(edge.getAttribute("data-e")), false);
  };
  const onKey = (event: KeyboardEvent) => {
    const edge = (event.target as Element).closest(".ttp-edge");
    if (!edge) return;
    const k = Number(edge.getAttribute("data-e"));
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      toggle(k, true);
    } else if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const n = EDGES.length;
      focus = event.key === "Home" ? 0 : event.key === "End" ? n - 1 : (k + (event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : n - 1)) % n;
      for (const g of plot.querySelectorAll<SVGGElement>(".ttp-edge")) g.setAttribute("tabindex", g.getAttribute("data-e") === String(focus) ? "0" : "-1");
      plot.querySelector<SVGGElement>(`.ttp-edge[data-e="${focus}"]`)?.focus();
    }
  };
  const onButton = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    mask = b.name === "clear" ? 0 : EXAMPLE;
    note(mask);
    sched.schedule();
  };

  plot.addEventListener("click", onClick);
  plot.addEventListener("keydown", onKey);
  button("clear").addEventListener("click", onButton);
  button("example").addEventListener("click", onButton);
  button("clear").disabled = false;
  button("example").disabled = false;
  draw(false);
  return () => {
    plot.removeEventListener("click", onClick);
    plot.removeEventListener("keydown", onKey);
    button("clear").removeEventListener("click", onButton);
    button("example").removeEventListener("click", onButton);
    sched.cancel();
  };
}
