// Browser side of the straggler timeline: switches the policy, draws a new job
// from the same scenario, and redraws with the narrow layout on a phone.

import { enableControls, frameScheduler } from "../../shared/dom";
import { POLICIES, type Policy } from "./model";
import { chart, compute, NARROW_PX, stats, W, W_NARROW, type Computed, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.sgt");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const chartEl = figure.querySelector<HTMLElement>('[data-part="chart"]')!;
  const statsEl = figure.querySelector<HTMLElement>('[data-part="stats"]')!;
  const buttons = [...figure.querySelectorAll<HTMLButtonElement>("button[data-policy]")];
  const reroll = figure.querySelector<HTMLButtonElement>('button[name="reroll"]')!;
  let c: Computed = compute(s);
  let width = W;

  const draw = () => {
    width = figure.clientWidth > 0 && figure.clientWidth < NARROW_PX ? W_NARROW : W;
    chartEl.innerHTML = chart(s, c, width);
    statsEl.innerHTML = stats(s, c);
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.policy === s.policy));
  };
  const sched = frameScheduler(draw);

  const onPolicy = (event: Event) => {
    const b = event.currentTarget as HTMLButtonElement;
    const p = b.dataset.policy as Policy;
    if (!(POLICIES as readonly string[]).includes(p)) return;
    s.policy = p;
    sched.schedule();
  };
  const onReroll = () => {
    s.seed += 1;
    c = compute(s);
    sched.schedule();
  };
  const ro = new ResizeObserver(() => {
    const want = figure.clientWidth > 0 && figure.clientWidth < NARROW_PX ? W_NARROW : W;
    if (want !== width) sched.schedule();
  });

  for (const b of buttons) b.addEventListener("click", onPolicy);
  reroll.addEventListener("click", onReroll);
  ro.observe(figure);
  enableControls(figure);
  draw();
  return () => {
    sched.cancel();
    ro.disconnect();
    for (const b of buttons) b.removeEventListener("click", onPolicy);
    reroll.removeEventListener("click", onReroll);
  };
}
