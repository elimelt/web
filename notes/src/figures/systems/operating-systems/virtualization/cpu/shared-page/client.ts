import { define, enable, part } from "#lib/figure.ts";
import type { Run, Thing } from "./model.ts";
import { SAY, bars, board } from "./render.ts";

define("cpu-shared", (root) => {
  let moved: Thing | null = null;
  const draw = (focus = false) => {
    const run: Run = moved && moved !== "cpuid" ? moved : "usual";
    const at = (document.activeElement as HTMLElement | null)?.dataset?.thing;
    part(root, "board").innerHTML = board(moved);
    part(root, "say").textContent = SAY[moved ?? "usual"];
    part(root, "bars").innerHTML = bars(run);
    if (focus && at) root.querySelector<HTMLElement>(`[data-thing="${at}"]`)?.focus();
  };
  enable(root);
  root.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-thing]");
    if (!b) return;
    const t = b.dataset.thing as Thing;
    moved = moved === t ? null : t;
    draw(true);
  });
  return {
    apply(state) {
      moved = state === "usual" ? null : (state as Thing);
      draw();
    },
  };
});
