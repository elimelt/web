// Browser side of the real-time schedule figure. For a two-task set, picking
// a cell of the (C1, C2) map reruns both schedules and the schedulability
// tests for that pair. The cells form a radio group: arrow keys move C1
// across and C2 up and down. A three-task copy is static.

import { frameScheduler, lookup } from "../../shared/dom";
import { chartHtml, testsHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rts");
  if (!figure) return () => {};
  const grid = figure.querySelector<HTMLElement>(".rts-grid");
  if (!grid) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const chart = parts.part("chart");
  const tests = parts.part("tests");
  const cells = [...grid.querySelectorAll<HTMLButtonElement>("button.rts-cell")];
  const cellAt = (c1: number, c2: number) => cells.find((b) => Number(b.dataset.c1) === c1 && Number(b.dataset.c2) === c2);
  const sched = frameScheduler(() => {
    chart.innerHTML = chartHtml(s);
    tests.innerHTML = testsHtml(s);
  });
  const pick = (cell: HTMLButtonElement, focus: boolean) => {
    s.tasks[0].c = Number(cell.dataset.c1);
    s.tasks[1].c = Number(cell.dataset.c2);
    for (const b of cells) {
      const on = b === cell;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    }
    if (focus) cell.focus();
    sched.schedule();
  };
  const onClick = (e: Event) => {
    const cell = (e.target as Element).closest<HTMLButtonElement>("button.rts-cell");
    if (cell) pick(cell, false);
  };
  const onKey = (e: KeyboardEvent) => {
    const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const d = steps[e.key];
    if (!d) return;
    e.preventDefault();
    const next = cellAt(s.tasks[0].c + d[0], s.tasks[1].c + d[1]);
    if (next) pick(next, true);
  };
  grid.addEventListener("click", onClick);
  grid.addEventListener("keydown", onKey);
  for (const b of cells) b.disabled = false;
  return () => {
    sched.cancel();
    grid.removeEventListener("click", onClick);
    grid.removeEventListener("keydown", onKey);
  };
}
