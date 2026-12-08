// Browser side of the warp-issue figure: kernel and scheduler buttons, warp and
// latency sliders, and a redraw of the timeline, chart and numbers after each
// change. The chart reruns the simulation for all 16 warp counts, so it is
// recomputed only when the kernel, scheduler or latency changes.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { curve, presetKey, PRESETS, simulate, WARM, type Kernel, type Policy, type State } from "./model";
import { chartLabel, chartSvg, readout, shapeText, statsHtml, timelineLabel, timelineSvg, TRACE_LEN, type View } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.wis");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const state: State = { ...PRESETS[presetKey(figure.dataset.preset)] };
  let util: number[] | null = null;

  const draw = () => {
    if (!util) util = curve(state.kernel, state.L, state.policy);
    const run = simulate(state.kernel, state.W, state.L, state.policy, { trace: { from: WARM, len: TRACE_LEN } });
    const v: View = { run, util };
    const tl = part("timeline");
    tl.innerHTML = timelineSvg(state, v);
    tl.setAttribute("aria-label", timelineLabel(state, v));
    const ch = part("chart");
    ch.innerHTML = chartSvg(state, v);
    ch.setAttribute("aria-label", chartLabel(state, v));
    part("shape").textContent = shapeText(state.kernel);
    part("stats").innerHTML = statsHtml(state, v);
    part("readout").textContent = readout(state, v);
    output("w-out").value = String(state.W);
    output("l-out").value = `${state.L} cycles`;
    input("warps").setAttribute("aria-valuetext", `${state.W} ${state.W === 1 ? "warp" : "warps"}`);
    input("latency").setAttribute("aria-valuetext", `${state.L} cycles`);
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[name]")) {
      const on = b.name === "kernel" ? b.value === state.kernel : b.value === state.policy;
      b.setAttribute("aria-pressed", String(on));
    }
  };
  const frame = frameScheduler(draw);

  const onInput = (event: Event) => {
    const t = event.target as HTMLInputElement;
    if (!figure.contains(t)) return;
    if (t.name === "warps") state.W = Number(t.value);
    else if (t.name === "latency") {
      state.L = Number(t.value);
      util = null;
    } else return;
    frame.schedule();
  };
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[name]");
    if (!b || !figure.contains(b)) return;
    if (b.name === "kernel") state.kernel = b.value as Kernel;
    else if (b.name === "policy") state.policy = b.value as Policy;
    else return;
    util = null;
    frame.schedule();
  };

  // Keep the sliders in step with the preset even if the browser restored old form values.
  input("warps").value = String(state.W);
  input("latency").value = String(state.L);
  enableControls(figure);
  draw();
  figure.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  return () => {
    frame.cancel();
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
  };
}
