// Browser side of the replication lag figure: the checkboxes choose which
// session guarantees are enforced, and Start, Back and Next move through the
// simulation's steps. A change of guarantees reruns the simulation and keeps
// the same moment in time.

import { enableControls, frameScheduler, instancePrefix, lookup } from "../../shared/dom";
import { esc } from "../../shared/format";
import { PRESETS, presetKey, sameMoment, simulate, type Guarantees, type Outcome } from "./model";
import { chart, chips, counter, NARROW_PX, OFF, W, W_NARROW } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rlag");
  if (!figure) return () => {};
  const { part, input, button } = lookup(figure);
  const form = figure.querySelector<HTMLFormElement>("form.rlag-controls")!;
  const sc = PRESETS[presetKey(figure.dataset.preset)];
  const ids = instancePrefix("rlag");
  const g: Guarantees = { ...OFF };
  const boxes = (["ryw", "mr", "cp"] as const).map((k) => [k, input(k)] as const);
  // A reload or Back can restore ticked boxes; start from what they show.
  for (const [k, el] of boxes) g[k] = el.checked;
  let o: Outcome = simulate(sc, g);
  let step = 0;
  let narrow = figure.clientWidth > 0 && figure.clientWidth < NARROW_PX;
  const prev = button("prev");
  const next = button("next");
  const first = button("first");

  const draw = () => {
    part("plot").innerHTML = chart(o, step, narrow ? W_NARROW : W, ids);
    part("text").innerHTML = esc(o.steps[step].text);
    part("chips").innerHTML = chips(o, step);
    part("count").textContent = counter(o, step);
    prev.disabled = first.disabled = step === 0;
    next.disabled = step === o.steps.length - 1;
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onChange = () => {
    for (const [k, el] of boxes) g[k] = el.checked;
    const n = simulate(sc, g);
    step = sameMoment(o, step, n);
    o = n;
    schedule();
  };
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest("button");
    if (!b || !form.contains(b)) return;
    if (b.name === "next") step = Math.min(step + 1, o.steps.length - 1);
    else if (b.name === "prev") step = Math.max(step - 1, 0);
    else if (b.name === "first") step = 0;
    schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();

  const ro = new ResizeObserver(() => {
    const now = figure.clientWidth < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      schedule();
    }
  });
  ro.observe(figure);

  enableControls(figure);
  draw();
  form.addEventListener("change", onChange);
  form.addEventListener("click", onClick);
  form.addEventListener("submit", onSubmit);
  return () => {
    cancel();
    ro.disconnect();
    form.removeEventListener("change", onChange);
    form.removeEventListener("click", onClick);
    form.removeEventListener("submit", onSubmit);
  };
}
