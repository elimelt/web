// Browser side of the negative-downsampling figure. The build drew the default
// state; the script fetches the same recorded prediction histograms (about
// 23 KB) when the figure comes near the viewport, then recomputes NE,
// calibration, AUC and the reliability groups on every control change.

import { enableControls, frameScheduler, lookup, whenVisible } from "../../shared/dom";
import { readout, reliabilityChart, stripChart, valueText } from "./draw";
import { type CtrData, decode, DEFAULTS, groups, metrics, neGrid, predictions, type RawData, run } from "./model";

let cached: Promise<CtrData> | null = null;

export function mount(root: HTMLElement): () => void {
  const fig = root.querySelector<HTMLElement>("figure.ctrds");
  if (!fig) return () => {};
  const { part, input, output } = lookup(fig);
  const slider = input("r");
  const form = fig.querySelector("form");
  const s = { ...DEFAULTS };
  let d: CtrData | null = null;
  let grid: number[][] = [];
  let alive = true;

  const draw = () => {
    if (!d) return;
    const r = run(d, s);
    const pRaw = predictions(r, false);
    const pRec = predictions(r, true);
    part("readout").innerHTML = readout(d, s, metrics(r, pRaw), metrics(r, pRec));
    part("rel").innerHTML = reliabilityChart(d, s, groups(r, pRaw), groups(r, pRec));
    part("strip").innerHTML = stripChart(d, s, grid);
    const w = d.rates[s.r];
    output("w-out").textContent = String(w);
    slider.setAttribute("aria-valuetext", valueText(w));
    for (const b of fig.querySelectorAll<HTMLButtonElement>('button[name="seed"]'))
      b.setAttribute("aria-pressed", String(Number(b.value) === s.s));
  };
  const frame = frameScheduler(draw);

  const onClick = (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[name="seed"]');
    if (!b || !fig.contains(b) || b.disabled || !d) return;
    s.s = Number(b.value);
    frame.schedule();
  };
  const onInput = () => {
    s.r = Number(slider.value);
    frame.schedule();
  };
  const onSubmit = (e: Event) => e.preventDefault();

  const stopWatching = whenVisible(fig, (visible) => {
    if (!visible || d) return;
    stopWatching();
    cached ??= fetch(`${fig.dataset.base ?? ""}figure-hist.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`${res.status}`);
        return res.json() as Promise<RawData>;
      })
      .then(decode);
    cached
      .then((data) => {
        if (!alive) return;
        d = data;
        grid = neGrid(d);
        // a restored slider position (Back, reload) wins over the default
        const restored = Number(slider.value);
        if (Number.isInteger(restored) && restored >= 0 && restored < d.rates.length) s.r = restored;
        enableControls(fig);
        fig.addEventListener("click", onClick);
        slider.addEventListener("input", onInput);
        form?.addEventListener("submit", onSubmit);
        frame.schedule();
      })
      .catch((err) => {
        cached = null;
        part("readout").insertAdjacentHTML("beforeend", `<p class="ctrds-error">The prediction data didn't load (${(err as Error).message}).</p>`);
      });
  });

  return () => {
    alive = false;
    stopWatching();
    frame.cancel();
    fig.removeEventListener("click", onClick);
    slider.removeEventListener("input", onInput);
    form?.removeEventListener("submit", onSubmit);
  };
}
