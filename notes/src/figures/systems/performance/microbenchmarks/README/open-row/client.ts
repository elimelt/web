// Browser side: press a cell to load from it; arrow keys move between cells.
import { define, enable, part } from "#lib/figure.ts";
import { COLUMNS, ROWS, run } from "./model.ts";
import { START, amps, cellClass, log } from "./render.ts";

define("open-row", (root) => {
  const cells = part(root, "cells");
  let asked = START;

  const draw = () => {
    const all = run(asked);
    const last = all[all.length - 1];
    for (const b of cells.querySelectorAll("button")) b.className = cellClass(last, Number(b.dataset.row), Number(b.dataset.column));
    part(root, "amps").innerHTML = amps(last);
    part(root, "log").innerHTML = log(all);
  };
  const at = (row: number, column: number) => cells.querySelector<HTMLButtonElement>(`[data-row="${row}"][data-column="${column}"]`)!;
  const rest = (b: HTMLButtonElement) => {
    cells.querySelector('[tabindex="0"]')?.setAttribute("tabindex", "-1");
    b.tabIndex = 0;
  };

  cells.addEventListener("click", (event) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    rest(b);
    asked = [...asked, [Number(b.dataset.row), Number(b.dataset.column)]];
    draw();
  });
  cells.addEventListener("keydown", (event) => {
    const b = event.target as HTMLButtonElement;
    const move = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key];
    if (!move) return;
    event.preventDefault();
    const row = Math.max(1, Math.min(ROWS, Number(b.dataset.row) + move[0]));
    const column = Math.max(1, Math.min(COLUMNS, Number(b.dataset.column) + move[1]));
    rest(at(row, column));
    at(row, column).focus();
  });
  enable(root);
  return {
    /** The whole story from an idle bank: "2 3, 2 6, 4 5". */
    apply(state) {
      asked = state.split(",").map((s) => s.trim().split(" ").map(Number) as [number, number]);
      draw();
    },
  };
});
