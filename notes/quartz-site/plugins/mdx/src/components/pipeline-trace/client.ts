// Browser side of the pipeline trace: step through the calls and switch
// between the two recorded runs.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { callLine, lanes, load, narration, pipePanel, procs, stepLabel, type State } from "./render";
import { RUNS, type RunKey } from "./model";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.plt");
  if (!figure) return () => {};
  const { part, button, output, input } = lookup(figure);
  let state: State = load((figure.dataset.run as RunKey) ?? "reader-first", 0);
  const scrub = input("scrub");

  const draw = () => {
    const last = state.run.steps.length - 1;
    part("procs").innerHTML = procs(state);
    part("pipe").innerHTML = pipePanel(state);
    part("call").innerHTML = callLine(state);
    part("narr").textContent = narration(state);
    part("lanes").innerHTML = lanes(state);
    output("step").value = stepLabel(state);
    scrub.max = String(last);
    scrub.value = String(state.step);
    scrub.setAttribute("aria-valuetext", stepLabel(state));
    button("first").disabled = button("prev").disabled = state.step === 0;
    button("next").disabled = button("last").disabled = state.step === last;
    for (const k of RUNS) button(`run-${k}`).setAttribute("aria-pressed", String(state.key === k));
  };
  const frame = frameScheduler(draw);

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const last = state.run.steps.length - 1;
    if (b.name === "first") state.step = 0;
    else if (b.name === "prev") state.step = Math.max(0, state.step - 1);
    else if (b.name === "next") state.step = Math.min(last, state.step + 1);
    else if (b.name === "last") state.step = last;
    else if (b.name.startsWith("run-")) state = load(b.name.slice(4) as RunKey, 0);
    else return;
    draw();
  };
  const onInput = () => {
    state.step = Number(scrub.value);
    frame.schedule();
  };

  figure.addEventListener("click", onClick);
  scrub.addEventListener("input", onInput);
  enableControls(figure);
  draw();
  return () => {
    frame.cancel();
    figure.removeEventListener("click", onClick);
    scrub.removeEventListener("input", onInput);
  };
}
