// Browser side of the barrier figure: the policy buttons and the time-slice
// slider rerun the simulation and redraw the chart and the status lines. The
// x axis spans the latest finish over every policy and slice, so it never
// rescales.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { policyOf, presetKey, quantumOf, run, span } from "./model";
import { aria, chart, qOut, qValueText, sliceUsed, stats } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.mpsch");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const slider = input("q");
  const key = presetKey(figure.dataset.preset);
  const end = span(key);
  const buttons = Array.from(figure.querySelectorAll<HTMLButtonElement>('button[name="policy"]'));
  // Read the slider as the browser restored it, before the first draw.
  let policy = policyOf(key, figure.dataset.policy);
  let q = quantumOf(slider.value);

  const draw = () => {
    const r = run(key, policy, q);
    part("chart").innerHTML = chart(key, r, end);
    part("chart").setAttribute("aria-label", aria(key, r));
    part("stats").innerHTML = stats(key, r);
    // the slice does nothing under space sharing, so the slider is switched off there
    slider.disabled = !sliceUsed(policy);
    output("q").textContent = qOut(policy, q);
    slider.setAttribute("aria-valuetext", qValueText(policy, q));
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.value === policy));
  };
  const frame = frameScheduler(draw);

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="policy"]');
    if (!b) return;
    policy = policyOf(key, b.value);
    draw();
  };
  const onInput = () => {
    q = quantumOf(slider.value);
    frame.schedule();
  };

  figure.addEventListener("click", onClick);
  slider.addEventListener("input", onInput);
  enableControls(figure);
  draw();
  return () => {
    frame.cancel();
    figure.removeEventListener("click", onClick);
    slider.removeEventListener("input", onInput);
  };
}
