// Browser side: choose a tablet's METADATA row, then do something to it.

import { define, enable, part } from "#lib/figure.ts";
import type { Op } from "../webtable/files.ts";
import { act, drawingHtml, opening, opsHtml, rowsHtml, stepsHtml } from "./render.ts";

define("bigtable-files", (root) => {
  let s = opening();
  const rows = part(root, "rows");
  const ops = part(root, "ops");
  const draw = () => {
    rows.innerHTML = rowsHtml(s);
    part(root, "drawing").innerHTML = drawingHtml(s);
    part(root, "steps").innerHTML = stepsHtml(s);
    const held = (document.activeElement as HTMLElement | null)?.dataset?.op;
    ops.innerHTML = opsHtml(s, true);
    if (held) (ops.querySelector<HTMLElement>(`[data-op="${held}"]:not(:disabled)`) ?? ops.querySelector<HTMLElement>("button:not(:disabled)"))?.focus();
  };
  const choose = (id: number, focus = false) => {
    s = { ...s, chosen: id };
    draw();
    if (focus) rows.querySelector<HTMLElement>(`[data-entry="${id}"]`)?.focus();
  };
  enable(root);
  draw();
  rows.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-entry]");
    if (b) choose(Number(b.dataset.entry), true);
  });
  rows.addEventListener("keydown", (event) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const ids = s.store.entries.map((e) => e.id);
    choose(ids[(ids.indexOf(s.chosen) + step + ids.length) % ids.length], true);
  });
  ops.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-op]");
    if (!b) return;
    s = act(s, b.dataset.op as Op);
    draw();
  });
  part(root, "again").addEventListener("click", () => {
    s = opening();
    draw();
  });
  return {
    /** Steps from the opening, such as "merge,1:merge": a number first chooses that row from the top. */
    apply(state) {
      s = opening();
      for (const word of state.split(",").filter(Boolean)) {
        const [a, b] = word.split(":");
        if (b) s = { ...s, chosen: s.store.entries[Number(a) - 1].id };
        s = act(s, (b ?? a) as Op);
      }
      draw();
    },
  };
});
