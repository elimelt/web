// Browser side of the socket timeline: step through the recorded events, and
// in the overflow preset switch between the runs recorded with each backlog.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { chart, initialState, legend, NARROW_PX, narrate, readout, setBacklog, stepLabel, title, W, W_NARROW, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.skt");
  if (!figure) return () => {};
  const { part, button, input, output } = lookup(figure);
  const state: State = initialState({ preset: figure.dataset.preset, backlog: figure.dataset.backlog });
  const slider = input("step");
  let narrow = figure.clientWidth > 0 && figure.clientWidth < NARROW_PX;

  const draw = () => {
    const r = state.run;
    const last = r.events.length - 1;
    part("chart").innerHTML = chart(state, narrow ? W_NARROW : W);
    part("legend").innerHTML = legend(state);
    part("title").textContent = title(r, r.events[state.step]);
    part("narration").textContent = narrate(r, state.step);
    part("readout").innerHTML = readout(state);
    const label = stepLabel(state);
    output("when").value = label;
    slider.max = String(last);
    slider.value = String(state.step);
    slider.setAttribute("aria-valuetext", label);
    button("first").disabled = button("prev").disabled = state.step === 0;
    button("next").disabled = button("last").disabled = state.step === last;
    for (const b of figure.querySelectorAll<HTMLButtonElement>(".skt-backlog button")) {
      b.setAttribute("aria-pressed", String(b.name === `b${state.backlog}`));
    }
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const last = state.run.events.length - 1;
    if (b.name === "first") state.step = 0;
    else if (b.name === "prev") state.step = Math.max(0, state.step - 1);
    else if (b.name === "next") state.step = Math.min(last, state.step + 1);
    else if (b.name === "last") state.step = last;
    else if (/^b\d+$/.test(b.name)) setBacklog(state, Number(b.name.slice(1)));
    else return;
    schedule();
  };
  const onInput = () => {
    state.step = Number(slider.value);
    schedule();
  };
  const ro = new ResizeObserver(() => {
    const now = figure.clientWidth < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      schedule();
    }
  });
  ro.observe(figure);

  figure.addEventListener("click", onClick);
  slider.addEventListener("input", onInput);
  enableControls(figure);
  draw();
  return () => {
    cancel();
    ro.disconnect();
    figure.removeEventListener("click", onClick);
    slider.removeEventListener("input", onInput);
  };
}
