// The row of places for a read, shared by the board and the comparison of the two kernels' lists.

import { part } from "#lib/figure.ts";
import { parse, press, slots } from "./render.ts";

export function readsRow(root: HTMLElement, first: number[], show: (reads: number[]) => void): (state: string) => void {
  const row = part(root, "slots");
  let extra = first.slice(1); // the reads after the first, in the order they were placed
  const draw = () => {
    const reads = [0, ...extra].sort((a, b) => a - b);
    const at = (document.activeElement as HTMLElement | null)?.dataset?.at;
    const had = row.contains(document.activeElement);
    row.innerHTML = slots(reads).replaceAll(" disabled", "");
    if (had) row.querySelector<HTMLElement>(`[data-at="${at}"]`)?.focus();
    show(reads);
  };
  row.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-at]");
    if (!b) return;
    extra = press(extra, Number(b.dataset.at));
    draw();
  });
  draw();
  return (state) => {
    extra = parse(state).slice(1);
    draw();
  };
}
