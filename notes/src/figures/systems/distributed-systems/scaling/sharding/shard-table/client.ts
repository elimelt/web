import { define, part } from "#lib/figure.ts";
import { BY_COUNT, FEWEST } from "./model.ts";
import { columnsHtml, scoreHtml } from "./render.ts";

define("shard-table", (root) => {
  let taken = new Set(BY_COUNT);
  const cols = part(root, "cols");
  const draw = () => {
    cols.innerHTML = columnsHtml(taken, true);
    part(root, "score").innerHTML = scoreHtml(taken);
  };
  cols.addEventListener("click", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-shard]");
    if (!el) return;
    const s = Number(el.dataset.shard);
    if (!taken.delete(s)) taken.add(s);
    draw();
    cols.querySelector<HTMLElement>(`[data-shard="${s}"]`)?.focus({ preventScroll: true });
  });
  draw();
  return {
    /** "none", "count" (eight shards, two from each server) or "load" (the best four). */
    apply(state) {
      taken = new Set({ none: [], count: BY_COUNT, load: FEWEST }[state]);
      draw();
    },
  };
});
