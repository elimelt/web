import { define, enable, part } from "#lib/figure.ts";
import { MOST } from "./model.ts";
import { barHtml, cellsHtml } from "./render.ts";

define("shard-moves", (root) => {
  const now = { from: 4, to: 5 };
  const draw = () => {
    for (const k of ["from", "to"] as const) part(root, k).textContent = `${now[k]}`;
    part(root, "cells").innerHTML = cellsHtml(now.from, now.to);
    part(root, "bar").innerHTML = barHtml(now.from, now.to);
    for (const b of root.querySelectorAll<HTMLButtonElement>("[data-step]")) {
      const [k, d] = b.dataset.step!.split(",") as ["from" | "to", string];
      b.setAttribute("aria-disabled", `${now[k] + +d < 1 || now[k] + +d > MOST}`);
    }
  };
  enable(root);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("[data-step]");
    if (!b || b.getAttribute("aria-disabled") === "true") return;
    const [k, d] = b.dataset.step!.split(",") as ["from" | "to", string];
    now[k] += +d;
    draw();
  });
  draw();
  return {
    /** "4 8": servers before and after. */
    apply(state) {
      [now.from, now.to] = state.split(" ").map(Number);
      draw();
    },
  };
});
