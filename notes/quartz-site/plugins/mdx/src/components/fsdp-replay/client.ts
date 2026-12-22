// Browser side of the FSDP2 replay: switches configuration, steps through the
// recorded events with the slider, the arrow buttons or the arrow keys, and
// redraws the unit row, the event sentence and the memory chart.

import { enableControls, frameScheduler, instancePrefix, lookup } from "../../shared/dom";
import { bodyHtml, snapshots, type State } from "./render";
import { PREFETCH, RESHARD, type Prefetch, type Reshard } from "./model";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.fr");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const units = parts.part("units");
  const status = parts.part("status");
  const chart = parts.part("chart");
  const stats = parts.part("stats");
  const slider = parts.input("at");
  const out = parts.output("at");
  status.id = instancePrefix("fr-status");
  slider.setAttribute("aria-describedby", status.id);

  const draw = () => {
    const b = bodyHtml(s);
    units.innerHTML = b.units;
    status.innerHTML = b.status;
    chart.innerHTML = b.chart;
    stats.innerHTML = b.stats;
    slider.max = String(b.n);
    slider.value = String(b.i + 1);
    out.textContent = String(b.i + 1);
    for (const btn of figure.querySelectorAll<HTMLButtonElement>("button[name=reshard], button[name=prefetch]")) {
      btn.setAttribute("aria-pressed", String(btn.value === (btn.name === "reshard" ? s.reshard : s.prefetch)));
    }
  };
  const sched = frameScheduler(draw);
  const current = () => Number(slider.value) - 1;
  const go = (i: number) => {
    const n = snapshots(s.reshard, s.prefetch).length;
    s.at = Math.max(0, Math.min(n - 1, i));
    sched.schedule();
  };

  const onClick = (e: Event) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!btn || !figure.contains(btn)) return;
    if (btn.name === "reshard" && (RESHARD as readonly string[]).includes(btn.value)) {
      s.reshard = btn.value as Reshard;
      s.at = -1;
      sched.schedule();
    } else if (btn.name === "prefetch" && (PREFETCH as readonly string[]).includes(btn.value)) {
      s.prefetch = btn.value as Prefetch;
      s.at = -1;
      sched.schedule();
    } else if (btn.name === "prev") go(current() - 1);
    else if (btn.name === "next") go(current() + 1);
    else if (btn.name === "peak") {
      s.at = -1;
      sched.schedule();
    }
  };
  const onInput = () => go(current());
  const controls = parts.part("controls");
  controls.addEventListener("click", onClick);
  slider.addEventListener("input", onInput);
  enableControls(figure);
  return () => {
    sched.cancel();
    controls.removeEventListener("click", onClick);
    slider.removeEventListener("input", onInput);
  };
}
