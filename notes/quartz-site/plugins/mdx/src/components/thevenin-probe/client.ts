// Browser side of the Thevenin probe: choosing terminals on the schematic,
// editing the load and switching networks.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { presets } from "./model";
import { agreement, chart, equivalents, initialState, measurements, reading, schematic, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.thevenin-probe");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="preset"]')!;
  const rlInput = input("rl");
  let state: State = initialState(select.value);
  const typed = Number(rlInput.value);
  if (typed > 0) state.rl = typed * 1000;

  const draw = () => {
    const focused = (document.activeElement as Element | null)?.closest?.(".tp-node")?.getAttribute("data-node");
    const r = reading(state);
    part("net").innerHTML = schematic(state);
    part("meas").innerHTML = measurements(state, r);
    part("chart").innerHTML = chart(state, r);
    part("eq").innerHTML = equivalents(state, r);
    part("agree").innerHTML = agreement(state, r);
    if (focused) part("net").querySelector<SVGGElement>(`.tp-node[data-node="${focused}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const pick = (id: string) => {
    if (state.a && state.b) {
      state.a = id;
      state.b = null;
    } else if (!state.a) state.a = id;
    else if (state.a === id) state.a = null;
    else state.b = id;
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const g = (event.target as Element).closest(".tp-node");
    if (g) pick(g.getAttribute("data-node")!);
  };
  const onKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest(".tp-node");
    if (g && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      pick(g.getAttribute("data-node")!);
    }
  };
  const onInput = () => {
    const v = Number(rlInput.value);
    if (Number.isFinite(v) && v > 0) {
      state.rl = v * 1000;
      schedule();
    }
  };
  const onChange = () => {
    state = initialState(select.value);
    rlInput.value = String(presets[state.preset].rl / 1000);
    figure.dataset.preset = state.preset;
    schedule();
  };

  part("net").addEventListener("click", onClick);
  part("net").addEventListener("keydown", onKey);
  rlInput.addEventListener("input", onInput);
  select.addEventListener("change", onChange);
  enableControls(figure);
  draw();

  return () => {
    part("net").removeEventListener("click", onClick);
    part("net").removeEventListener("keydown", onKey);
    rlInput.removeEventListener("input", onInput);
    select.removeEventListener("change", onChange);
    cancel();
  };
}
