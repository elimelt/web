// Browser side of the series-parallel reduction figure: picking resistors on
// the schematic, applying a legal reduction, undo and switching networks.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { combine } from "./model";
import { action, current, initialState, result, steps, svg, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.series-parallel-reduce");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="preset"]')!;
  let state: State = initialState(select.value || figure.dataset.preset || "ladder");

  const draw = () => {
    const focused = (document.activeElement as Element | null)?.closest?.(".spr-res")?.getAttribute("data-id");
    part("plot").innerHTML = svg(state);
    const a = action(state);
    part("pair").textContent = a.pair;
    part("why").textContent = a.why;
    button("series").disabled = !a.series;
    button("parallel").disabled = !a.parallel;
    button("undo").disabled = state.history.length < 2;
    button("restart").disabled = state.history.length < 2;
    part("steps").innerHTML = steps(state);
    part("result").innerHTML = result(state);
    if (focused) part("plot").querySelector<SVGGElement>(`.spr-res[data-id="${focused}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const pick = (id: string) => {
    state.selected = state.selected.includes(id) ? state.selected.filter((x) => x !== id) : [...state.selected, id].slice(-2);
    schedule();
  };

  const apply = (kind: "series" | "parallel") => {
    const [r, s] = state.selected;
    const out = combine(current(state), r, s, kind);
    if (!out) return;
    state.history = [...state.history, out.net];
    state.steps = [...state.steps, out.step];
    state.selected = [out.step.name];
    draw();
    part("plot").querySelector<SVGGElement>(`.spr-res[data-id="${out.step.name}"]`)?.focus();
  };

  const onPlotClick = (event: MouseEvent) => {
    const g = (event.target as Element).closest(".spr-res");
    if (g) pick(g.getAttribute("data-id")!);
    else if (state.selected.length) {
      state.selected = [];
      schedule();
    }
  };
  const onPlotKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest(".spr-res");
    if (g && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      pick(g.getAttribute("data-id")!);
    }
  };
  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b || b.disabled) return;
    if (b.name === "series" || b.name === "parallel") apply(b.name);
    else if (b.name === "undo") {
      state.history = state.history.slice(0, -1);
      state.steps = state.steps.slice(0, -1);
      state.selected = [];
      schedule();
    } else if (b.name === "restart") {
      state = initialState(state.preset);
      schedule();
    }
  };
  const onChange = () => {
    state = initialState(select.value);
    figure.dataset.preset = state.preset;
    schedule();
  };

  part("plot").addEventListener("click", onPlotClick);
  part("plot").addEventListener("keydown", onPlotKey);
  figure.addEventListener("click", onClick);
  select.addEventListener("change", onChange);
  enableControls(figure);
  draw();

  return () => {
    part("plot").removeEventListener("click", onPlotClick);
    part("plot").removeEventListener("keydown", onPlotKey);
    figure.removeEventListener("click", onClick);
    select.removeEventListener("change", onChange);
    cancel();
  };
}
