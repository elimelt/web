// Browser side of the pre-copy migration figure: the slider sets the write
// rate and the buttons the pattern, auto-converge and writer type; each change
// reruns the simulation in model.ts and redraws the chart and the table. The
// measured dots stay, dimmed once the settings leave the preset's.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { MEASURED } from "./data";
import { chart, presetName, presetState, rateText, readout, sameState, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ps");
  if (!figure) return () => {};
  const { input, output, part, button } = lookup(figure);
  const name = presetName(figure.dataset.preset);
  const base = presetState(name);
  const m = MEASURED[name];
  const s: State = { ...base };
  const slider = input("rate");
  const buttons = {
    uniform: button("uniform"),
    hot: button("hot"),
    ac: button("ac"),
    cpu: button("cpu"),
    wall: button("wall"),
  };

  const draw = () => {
    output("rate-out").value = rateText(s.rate);
    buttons.uniform.setAttribute("aria-pressed", String(s.pattern === "uniform"));
    buttons.hot.setAttribute("aria-pressed", String(s.pattern === "hot"));
    buttons.ac.setAttribute("aria-pressed", String(s.autoConverge));
    buttons.cpu.setAttribute("aria-pressed", String(s.writer === "cpu"));
    buttons.wall.setAttribute("aria-pressed", String(s.writer === "wall"));
    part("writer").hidden = !s.autoConverge;
    part("chart").innerHTML = chart(s, m, !sameState(s, base));
    part("readout").innerHTML = readout(s, m);
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onInput = () => {
    s.rate = Number(slider.value);
    schedule();
  };
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "uniform" || b.name === "hot") s.pattern = b.name;
    else if (b.name === "ac") s.autoConverge = !s.autoConverge;
    else if (b.name === "cpu" || b.name === "wall") s.writer = b.name;
    else return;
    schedule();
  };
  slider.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => {
    cancel();
    slider.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
  };
}
