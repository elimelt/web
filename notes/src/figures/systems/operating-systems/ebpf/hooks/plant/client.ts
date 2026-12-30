// Browser side: selecting a row shows its bytes at each stage.

import { define, part } from "#lib/figure.ts";
import { BOARDS } from "./model.ts";
import { rowsHtml, statesHtml } from "./render.ts";

define("probe-plant", (root) => {
  const board = BOARDS[root.dataset.board!];
  const rows = part(root, "rows");

  const plant = (i: number, focus = false) => {
    rows.innerHTML = rowsHtml(board, i);
    part(root, "states").innerHTML = statesHtml(board, i);
    for (const b of rows.querySelectorAll("button")) b.disabled = false;
    if (focus) rows.querySelector<HTMLButtonElement>(`button[value="${i}"]`)!.focus({ preventScroll: true });
  };
  rows.addEventListener("click", (event) => {
    const row = (event.target as Element).closest("button");
    if (row) plant(Number(row.value), true);
  });
  plant(board.shown);
  return {
    apply: (state) => plant(Number(state)),
  };
});
