// Browser side: a row's results appear once a probe has been put on it.

import { define, part } from "#lib/figure.ts";
import { BOARDS } from "./model.ts";
import { rowsHtml, statesHtml } from "./render.ts";

define("probe-plant", (root) => {
  const board = BOARDS[root.dataset.board!];
  const rows = part(root, "rows");
  const tried = new Set<number>();

  const plant = (i: number, focus = false) => {
    tried.add(i);
    rows.innerHTML = rowsHtml(board, i, tried);
    part(root, "states").innerHTML = statesHtml(board, i);
    for (const b of rows.querySelectorAll("button")) b.disabled = false;
    if (focus) rows.querySelector<HTMLButtonElement>(`button[value="${i}"]`)!.focus({ preventScroll: true });
  };
  rows.addEventListener("click", (event) => {
    const row = (event.target as Element).closest("button");
    if (row) plant(Number(row.value), true);
  });
  plant(board.start);
  return {
    apply: (state) => {
      if (state === "all") board.rows.forEach((_, i) => tried.add(i));
      plant(Number(state === "all" ? board.shown : state));
    },
  };
});
