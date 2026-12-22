// Browser side of the priority-inversion figure: clicking a cell of a task's
// execution bar cycles the locks it holds, dragging paints that choice along
// the bar, and all three schedules and the analysis are recomputed.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { CELLS, type Cell } from "./model";
import { analysis, initialState, runs, svg, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.pip");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const plot = part("plot");
  const preset = figure.querySelector<HTMLSelectElement>('select[name="preset"]')!;
  let state: State = initialState(preset.value);

  const draw = () => {
    const f = (document.activeElement as Element | null)?.closest?.(".pip-cell");
    const focus = f ? `[data-task="${f.getAttribute("data-task")}"][data-k="${f.getAttribute("data-k")}"]` : null;
    const all = runs(state);
    plot.innerHTML = svg(state, "wide", all) + svg(state, "narrow", all);
    const html = analysis(state, all);
    const wrap = document.createElement("div");
    wrap.innerHTML = html;
    const table = wrap.querySelector("table")!;
    const container = document.createElement("div");
    container.className = "table-container";
    table.replaceWith(container);
    container.append(table);
    part("analysis").replaceChildren(...wrap.childNodes);
    if (focus) {
      const svgs = [...plot.querySelectorAll("svg")].filter((el) => el.getBoundingClientRect().width > 0);
      svgs[0]?.querySelector<SVGGElement>(`.pip-cell${focus}`)?.focus();
    }
  };
  const { schedule, cancel } = frameScheduler(draw);

  const setCell = (task: number, k: number, c: Cell) => {
    if (state.tasks[task].cells[k] === c) return;
    state = { ...state, tasks: state.tasks.map((t, i) => (i === task ? { ...t, cells: t.cells.map((x, j) => (j === k ? c : x)) } : t)) };
    schedule();
  };
  const next = (c: Cell): Cell => CELLS[(CELLS.indexOf(c) + 1) % CELLS.length];

  let paint: { task: number; value: Cell; pointer: number } | null = null;
  const cellOf = (el: Element | null) => {
    const g = el?.closest?.(".pip-cell");
    return g ? { task: Number(g.getAttribute("data-task")), k: Number(g.getAttribute("data-k")) } : null;
  };

  const onDown = (event: PointerEvent) => {
    const c = cellOf(event.target as Element);
    if (!c || event.button !== 0) return;
    event.preventDefault();
    const value = next(state.tasks[c.task].cells[c.k]);
    paint = { task: c.task, value, pointer: event.pointerId };
    setCell(c.task, c.k, value);
  };
  const onMove = (event: PointerEvent) => {
    if (!paint || event.pointerId !== paint.pointer) return;
    const c = cellOf(document.elementFromPoint(event.clientX, event.clientY));
    if (c && c.task === paint.task) setCell(c.task, c.k, paint.value);
  };
  const onUp = () => {
    paint = null;
  };

  const onKey = (event: KeyboardEvent) => {
    const c = cellOf(event.target as Element);
    if (!c) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setCell(c.task, c.k, next(state.tasks[c.task].cells[c.k]));
    } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      const svgEl = (event.target as Element).closest("svg")!;
      const k = c.k + (event.key === "ArrowRight" ? 1 : -1);
      const to = svgEl.querySelector<SVGGElement>(`.pip-cell[data-task="${c.task}"][data-k="${k}"]`);
      if (to) {
        event.preventDefault();
        to.focus();
      }
    }
  };

  const onChange = (event: Event) => {
    if ((event.target as HTMLSelectElement).name !== "preset") return;
    state = initialState(preset.value);
    figure.dataset.preset = state.preset;
    schedule();
  };
  const onClick = (event: MouseEvent) => {
    if ((event.target as Element).closest('button[name="reset"]')) {
      state = initialState(preset.value);
      schedule();
    }
  };

  plot.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  plot.addEventListener("keydown", onKey);
  figure.addEventListener("change", onChange);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => {
    plot.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    plot.removeEventListener("keydown", onKey);
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("click", onClick);
    cancel();
  };
}
