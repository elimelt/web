// Browser side of the DRR stepper: Step runs one more DRR visit, Back undoes
// one, and the quantum slider reruns the whole schedule at the new quantum,
// keeping the same number of visits where it can.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { PRESETS, presetKey, view } from "./model";
import { build, flows, say, stats, timeline } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.drr");
  if (!figure) return () => {};
  const { part, input, output, button } = lookup(figure);
  const key = presetKey(figure.dataset.preset);
  let q = Number(figure.dataset.quantum) || PRESETS[key].quantum;
  let sim = build(key, q);
  let steps = sim.visits.length;

  const draw = () => {
    const v = view(sim, steps);
    part("flows").innerHTML = flows(key, sim, v);
    part("say").innerHTML = say(key, sim, v);
    part("chart").innerHTML = timeline(sim, v);
    part("stats").innerHTML = stats(sim, v);
    output("quantum-out").textContent = `${q.toLocaleString("en-US")} B`;
    button("back").disabled = steps === 0;
    button("reset").disabled = steps === 0;
    button("step").disabled = steps >= sim.visits.length;
    button("end").disabled = steps >= sim.visits.length;
  };
  const frame = frameScheduler(draw);

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.name === "step") steps = Math.min(sim.visits.length, steps + 1);
    else if (b.name === "back") steps = Math.max(0, steps - 1);
    else if (b.name === "reset") steps = 0;
    else if (b.name === "end") steps = sim.visits.length;
    else return;
    draw();
  };
  const onInput = () => {
    const atEnd = steps >= sim.visits.length;
    q = Number(input("quantum").value);
    sim = build(key, q);
    steps = atEnd ? sim.visits.length : Math.min(steps, sim.visits.length);
    frame.schedule();
  };

  figure.addEventListener("click", onClick);
  input("quantum").addEventListener("input", onInput);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    input("quantum").removeEventListener("input", onInput);
    frame.cancel();
  };
}
