// Browser side of the lottery and stride figure: Step advances one quantum,
// Play runs to quantum N, Reset returns to quantum 0, New draw reruns the
// lottery with the next seed, and the preset select changes the tickets and
// returns to quantum N.

import { enableControls, instancePrefix, lookup, prefersReducedMotion } from "../../shared/dom";
import { N, presetKey, run } from "./model";
import { aria, chart, defs, legend, seedOf, stats } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.shs");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="preset"]');
  if (!select) return () => {};
  const clip = instancePrefix("shs-clip");
  let key = presetKey(select.value || figure.dataset.preset);
  let seed = seedOf(figure.dataset.seed);
  let r = run(key, seed);
  let k = N;
  let timer = 0;

  const stop = () => {
    if (timer) window.clearInterval(timer);
    timer = 0;
  };
  const draw = () => {
    part("legend").innerHTML = legend(r);
    part("plot").innerHTML = chart(r, k, clip);
    part("stats").innerHTML = stats(r, k);
    part("chart").setAttribute("aria-label", aria(r, k));
    button("play").textContent = timer ? "Pause" : "Play";
    button("reset").disabled = k === 0;
    button("step").disabled = k >= N;
  };
  const tick = () => {
    k = Math.min(N, k + (prefersReducedMotion() ? 10 : 1));
    if (k >= N) stop();
    draw();
  };
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.name === "step") {
      stop();
      k = Math.min(N, k + 1);
    } else if (b.name === "reset") {
      stop();
      k = 0;
    } else if (b.name === "play") {
      if (timer) stop();
      else {
        if (k >= N) k = 0;
        timer = window.setInterval(tick, prefersReducedMotion() ? 400 : 40);
      }
    } else if (b.name === "draw") {
      seed += 1;
      r = run(key, seed);
    } else return;
    draw();
  };
  const onChange = () => {
    // A new preset opens at quantum N, as the figure does on load.
    stop();
    key = presetKey(select.value);
    r = run(key, seed);
    k = N;
    draw();
  };

  part("defs").innerHTML = defs(clip);
  figure.addEventListener("click", onClick);
  select.addEventListener("change", onChange);
  enableControls(figure);
  draw();
  return () => {
    stop();
    figure.removeEventListener("click", onClick);
    select.removeEventListener("change", onChange);
  };
}
