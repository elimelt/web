// Browser side of the SSP timeline: switches the staleness bound, draws new
// device times, and redraws with the narrow layout on a phone.

import { enableControls, frameScheduler } from "../../shared/dom";
import { BOUNDS } from "./model";
import { chart, compute, NARROW_PX, stats, W, W_NARROW, type Computed, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rzssp");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const chartEl = figure.querySelector<HTMLElement>('[data-part="chart"]')!;
  const statsEl = figure.querySelector<HTMLElement>('[data-part="stats"]')!;
  const buttons = [...figure.querySelectorAll<HTMLButtonElement>("button[data-bound]")];
  const reroll = figure.querySelector<HTMLButtonElement>('button[name="reroll"]')!;
  let c: Computed = compute(s);
  let width = W;

  const pick = () => (figure.clientWidth > 0 && figure.clientWidth < NARROW_PX ? W_NARROW : W);
  const draw = () => {
    width = pick();
    chartEl.innerHTML = chart(s, c, width);
    statsEl.innerHTML = stats(s, c);
    for (const b of buttons) b.setAttribute("aria-pressed", String(Number(b.dataset.bound) === s.bound));
  };
  const sched = frameScheduler(draw);

  const onBound = (event: Event) => {
    const i = Number((event.currentTarget as HTMLButtonElement).dataset.bound);
    if (!(i >= 0 && i < BOUNDS.length)) return;
    s.bound = i;
    sched.schedule();
  };
  const onReroll = () => {
    s.seed += 1;
    c = compute(s);
    sched.schedule();
  };
  const ro = new ResizeObserver(() => {
    if (pick() !== width) sched.schedule();
  });

  for (const b of buttons) b.addEventListener("click", onBound);
  reroll.addEventListener("click", onReroll);
  ro.observe(figure);
  enableControls(figure);
  draw();
  return () => {
    sched.cancel();
    ro.disconnect();
    for (const b of buttons) b.removeEventListener("click", onBound);
    reroll.removeEventListener("click", onReroll);
  };
}
