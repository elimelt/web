// Browser side of the static timing analysis figure: re-runs the analysis
// when a slider moves, and shows the derivation for the node the reader
// selects (pointer, or Tab to the netlist and arrow keys).

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { analyze, NETLIST, PRESETS, presetKey, type Params } from "./model";
import { derivation, graph, SLIDERS, sliderOut, summary } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.sta");
  if (!figure) return () => {};
  const { input, output, part } = lookup(figure);
  const preset = PRESETS[presetKey(figure.dataset.preset)];
  let selected = figure.dataset.selected ?? preset.selected;
  const ids = NETLIST.map((n) => n.id);
  const plot = part("graph");
  plot.tabIndex = 0;
  plot.setAttribute("aria-label", "Netlist. Use the arrow keys to select a node.");

  const params = (): Params => {
    const p = { ...preset.params };
    for (const s of SLIDERS) p[s.name] = Number(input(s.name).value);
    return p;
  };
  const draw = () => {
    const p = params();
    for (const s of SLIDERS) output(`${s.name}-out`).value = sliderOut(s.name, p[s.name]);
    const a = analyze(NETLIST, p);
    plot.innerHTML = graph(a, p, selected);
    part("summary").innerHTML = summary(a);
    part("derive").innerHTML = derivation(a, p, selected);
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (event: Event) => {
    const g = (event.target as Element).closest<SVGGElement>("[data-node]");
    if (!g) return;
    selected = g.dataset.node ?? selected;
    schedule();
  };
  const onKey = (event: KeyboardEvent) => {
    const i = ids.indexOf(selected);
    if (event.key === "ArrowRight" || event.key === "ArrowDown") selected = ids[(i + 1) % ids.length];
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") selected = ids[(i - 1 + ids.length) % ids.length];
    else return;
    event.preventDefault();
    schedule();
  };
  figure.addEventListener("input", schedule);
  plot.addEventListener("click", onClick);
  plot.addEventListener("keydown", onKey);
  enableControls(figure);
  return () => {
    cancel();
    figure.removeEventListener("input", schedule);
    plot.removeEventListener("click", onClick);
    plot.removeEventListener("keydown", onKey);
  };
}
