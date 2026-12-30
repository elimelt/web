// Browser side: press a row to put one page in it that can't move, or take it out.

import { define, part } from "#lib/figure.ts";
import { USED } from "./model.ts";
import { rowsHtml, sumHtml } from "./render.ts";

define("huge-scanners", (root) => {
  const box = part(root, "board");
  const last = USED.length - 1;
  let pins: number[] = [];
  let focus = 0;

  const draw = (keep = false) => {
    box.innerHTML = rowsHtml(pins, true, focus);
    part(root, "sum").innerHTML = sumHtml(pins);
    if (keep) box.querySelector<HTMLElement>(`[data-row="${focus}"]`)?.focus({ preventScroll: true });
  };
  const rowOf = (event: Event) => (event.target as Element).closest<HTMLElement>("[data-row]");
  const flip = (i: number) => {
    pins = pins.includes(i) ? pins.filter((p) => p !== i) : [...pins, i];
    focus = i;
    draw(true);
  };

  draw();
  box.addEventListener("click", (event) => {
    const row = rowOf(event);
    if (row) flip(Number(row.dataset.row));
  });
  box.addEventListener("keydown", (event) => {
    const row = rowOf(event);
    if (!row) return;
    const i = Number(row.dataset.row);
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      flip(i);
      return;
    }
    const to = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: last }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    focus = Math.max(0, Math.min(last, to));
    draw(true);
  });

  return {
    /** "none", or a range of rows that get one stuck page each: "1-12". */
    apply(state) {
      const [from, to] = state.split("-").map(Number);
      pins = to ? Array.from({ length: to - from + 1 }, (_, k) => from - 1 + k) : [];
      focus = pins[0] ?? 0;
      draw();
    },
  };
});
