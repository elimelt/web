import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { COLUMNS, arrange, generate, sortBy, type Column, type Table } from "./model.ts";
import { LOADED, OPENING, ROWS, aria, kb, readout, strip, ticks } from "./render.ts";

define("storage-columns", (root) => {
  let table: Table | undefined;
  let order: Column[] = OPENING;
  const draw = eachFrame(() => {
    table ??= generate();
    const o = arrange(table, order, ROWS);
    COLUMNS.forEach((c, i) => {
      const rank = order.indexOf(c) + 1;
      const head = root.querySelector<HTMLElement>(`[data-column="${c}"]`)!;
      head.setAttribute("aria-label", aria(c, rank));
      head.querySelector("small")!.textContent = String(rank);
      part(root, `strip-${c}`).innerHTML = strip(table!, c, o.perm);
      part(root, `size-${c}`).innerHTML = kb(o.columns[i].bytes);
    });
    part(root, "ticks").innerHTML = ticks(o);
    part(root, "out").innerHTML = readout(o);
  });
  root.addEventListener("click", (event) => {
    const c = (event.target as Element).closest<HTMLElement>("[data-column]")?.dataset.column as Column | undefined;
    if (!c) return;
    order = sortBy(order, c);
    draw();
  });
  enable(root);
  return {
    apply(state) {
      order = state === "loaded" ? LOADED : (state.split(" ").reduceRight<Column[]>((o, c) => sortBy(o, `l_${c}` as Column), OPENING));
      draw();
    },
  };
});
