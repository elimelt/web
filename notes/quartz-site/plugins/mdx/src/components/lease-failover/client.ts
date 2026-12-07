// Browser side of the lease failover figure: the buttons and the slider change
// the setting, and the timeline, legend and readout are recomputed.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { PRESETS, presetKey, simulate, type Setting } from "./model";
import { chart, legend, NARROW_PX, readout, W, W_NARROW } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lf");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const form = figure.querySelector<HTMLFormElement>("form.lf-controls")!;
  const s: Setting = { ...PRESETS[presetKey(figure.dataset.preset)].setting };
  let narrow = figure.clientWidth > 0 && figure.clientWidth < NARROW_PX;

  const draw = () => {
    for (const b of form.querySelectorAll<HTMLButtonElement>("button")) {
      const on = b.name === "sync" ? s.sync === (b.value === "1") : s.lease === (b.value === "1");
      b.setAttribute("aria-pressed", String(on));
    }
    const o = simulate(s);
    part("plot").innerHTML = chart(o, narrow ? W_NARROW : W);
    part("legend").innerHTML = legend(s);
    part("readout").innerHTML = readout(o);
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest("button");
    if (!b || !form.contains(b)) return;
    if (b.name === "sync") s.sync = b.value === "1";
    else if (b.name === "lease") s.lease = b.value === "1";
    schedule();
  };
  const slider = input("at");
  const onInput = () => {
    s.at = Number(slider.value);
    output("at-out").value = `${s.at} ms`;
    schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();

  // The build renders the wide layout; a narrow figure redraws with a smaller
  // coordinate system so the labels stay legible.
  const ro = new ResizeObserver(() => {
    const now = figure.clientWidth < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      schedule();
    }
  });
  ro.observe(figure);
  if (narrow) schedule();

  enableControls(figure);
  form.addEventListener("click", onClick);
  slider.addEventListener("input", onInput);
  form.addEventListener("submit", onSubmit);
  return () => {
    cancel();
    ro.disconnect();
    form.removeEventListener("click", onClick);
    slider.removeEventListener("input", onInput);
    form.removeEventListener("submit", onSubmit);
  };
}
