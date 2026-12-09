// Browser side of the SSP timeline: switches the scenario and the staleness bound, draws new
// device times, and redraws with the narrow layout on a phone.

import { enableControls, frameScheduler } from "../../shared/dom";
import { BOUNDS, SCENARIOS, type Scenario } from "./model";
import { chart, compute, legend, NARROW_PX, stats, W, W_NARROW, type Computed, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rzssp");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const chartEl = figure.querySelector<HTMLElement>('[data-part="chart"]')!;
  const statsEl = figure.querySelector<HTMLElement>('[data-part="stats"]')!;
  const legendEl = figure.querySelector<HTMLElement>('[data-part="legend"]')!;
  const buttons = [...figure.querySelectorAll<HTMLButtonElement>("button[data-bound]")];
  const scButtons = [...figure.querySelectorAll<HTMLButtonElement>("button[data-scenario]")];
  const reroll = figure.querySelector<HTMLButtonElement>('button[name="reroll"]')!;
  let c: Computed = compute(s);
  let width = W;

  const pick = () => (figure.clientWidth > 0 && figure.clientWidth < NARROW_PX ? W_NARROW : W);
  const draw = () => {
    width = pick();
    chartEl.innerHTML = chart(s, c, width);
    statsEl.innerHTML = stats(s, c);
    legendEl.innerHTML = legend(s);
    for (const b of buttons) b.setAttribute("aria-pressed", String(Number(b.dataset.bound) === s.bound));
    for (const b of scButtons) b.setAttribute("aria-pressed", String(b.dataset.scenario === s.scenario));
  };
  const sched = frameScheduler(draw);

  const onBound = (event: Event) => {
    const i = Number((event.currentTarget as HTMLButtonElement).dataset.bound);
    if (!(i >= 0 && i < BOUNDS.length)) return;
    s.bound = i;
    sched.schedule();
  };
  const onScenario = (event: Event) => {
    const sc = (event.currentTarget as HTMLButtonElement).dataset.scenario as Scenario;
    if (!(SCENARIOS as readonly string[]).includes(sc) || sc === s.scenario) return;
    s.scenario = sc;
    c = compute(s);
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
  for (const b of scButtons) b.addEventListener("click", onScenario);
  reroll.addEventListener("click", onReroll);
  ro.observe(figure);
  enableControls(figure);
  draw();
  return () => {
    sched.cancel();
    ro.disconnect();
    for (const b of buttons) b.removeEventListener("click", onBound);
    for (const b of scButtons) b.removeEventListener("click", onScenario);
    reroll.removeEventListener("click", onReroll);
  };
}
