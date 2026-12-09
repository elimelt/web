// Browser side of the two-tower logQ figure. The build drew the default state;
// the script fetches the same recorded runs (about 46 KB) when the figure comes
// near the viewport, then recomputes recall and slot shares on every change.

import { enableControls, frameScheduler, lookup, whenVisible } from "../../shared/dom";
import { readout, recallChart, shares, status } from "./draw";
import { BATCHES, configStats, decode, DEFAULTS, type Loss, type RawData, type TwoTowerData } from "./model";

let cached: Promise<TwoTowerData> | null = null;

export function mount(root: HTMLElement): () => void {
  const fig = root.querySelector<HTMLElement>("figure.twtw");
  if (!fig) return () => {};
  const { part } = lookup(fig);
  const s = { ...DEFAULTS };
  let d: TwoTowerData | null = null;
  let alive = true;

  const press = (name: string, value: string) => {
    for (const b of fig.querySelectorAll<HTMLButtonElement>(`button[name="${name}"]`)) b.setAttribute("aria-pressed", String(b.value === value));
  };

  const draw = () => {
    if (!d) return;
    const c = configStats(d, s, s.k);
    const ref = configStats(d, { loss: "full", batch: 0 }, s.k);
    part("status").innerHTML = status(s);
    part("chart").innerHTML = recallChart(d, s, c, ref);
    part("readout").innerHTML = readout(d, s, c, ref);
    part("shares").innerHTML = shares(d, s, c, ref);
    press("loss", s.loss);
    press("batch", String(s.batch));
    press("k", String(s.k));
    for (const b of fig.querySelectorAll<HTMLButtonElement>('button[name="batch"]')) b.disabled = s.loss === "full";
  };
  const frame = frameScheduler(draw);

  const onClick = (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[name]");
    if (!b || !fig.contains(b) || b.disabled || !d) return;
    if (b.name === "loss") s.loss = b.value as Loss;
    if (b.name === "batch" && BATCHES.includes(Number(b.value))) s.batch = Number(b.value);
    if (b.name === "k") s.k = Number(b.value);
    frame.schedule();
  };

  // The controls stay disabled until the recorded runs arrive; say so.
  fig.setAttribute("aria-busy", "true");
  part("loading").textContent = "Loading runs…";

  const stopWatching = whenVisible(fig, (visible) => {
    if (!visible || d) return;
    stopWatching();
    cached ??= fetch(`${fig.dataset.base ?? ""}twotower-figure.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`${res.status}`);
        return res.json() as Promise<RawData>;
      })
      .then(decode);
    cached
      .then((data) => {
        if (!alive) return;
        d = data;
        fig.removeAttribute("aria-busy");
        part("loading").textContent = "";
        enableControls(fig);
        fig.addEventListener("click", onClick);
        frame.schedule();
      })
      .catch((err) => {
        cached = null;
        fig.removeAttribute("aria-busy");
        part("loading").textContent = "";
        part("readout").insertAdjacentHTML("beforeend", `<p class="twtw-error">The run data didn't load (${(err as Error).message}).</p>`);
      });
  });

  return () => {
    alive = false;
    stopWatching();
    frame.cancel();
    fig.removeEventListener("click", onClick);
  };
}
