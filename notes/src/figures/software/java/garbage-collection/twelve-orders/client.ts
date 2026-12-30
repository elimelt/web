// Browser side: choose an order or a barrier; the drawings and lists follow.

import { define, enable, part } from "#lib/figure.ts";
import type { Barrier } from "./model.ts";
import { BARRIERS, LOST, cards, says, strip } from "./render.ts";

define("gc-twelve-orders", (root) => {
  let k = LOST;
  let barrier: Barrier = "none";
  const draw = () => {
    const focused = root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.k : undefined;
    part(root, "strip").innerHTML = strip(k, barrier);
    part(root, "says").innerHTML = says(k, barrier);
    part(root, "cards").innerHTML = cards(barrier, k);
    for (const b of root.querySelectorAll<HTMLElement>("[data-barrier]")) b.setAttribute("aria-pressed", String(b.dataset.barrier === barrier));
    enable(root);
    if (focused) root.querySelector<HTMLElement>(`[data-k="${focused}"]`)?.focus();
  };
  enable(root);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("button");
    if (b?.dataset.k) k = Number(b.dataset.k);
    else if (b?.dataset.barrier) barrier = b.dataset.barrier as Barrier;
    else return;
    draw();
  });
  return {
    // A barrier's name shows what it does to the order that would lose C.
    apply(state) {
      k = LOST;
      barrier = BARRIERS.find(([b]) => b === state)?.[0] ?? "none";
      draw();
    },
    target: () => part(root, "strip"),
  };
});
