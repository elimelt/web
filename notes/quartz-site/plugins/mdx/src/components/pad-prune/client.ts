// Browser side of the padding-pruning figure: the buttons pick the model and
// the strategy, the sliders set the clip length and the strategy's parameter,
// and every change recomputes the cut and redraws the strip, chart and readout.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { MODELS, N_CTX, type ModelName, type Strategy } from "./model";
import { CLIP, chart, clipText, clipValuetext, paramLabel, planOf, readout, strip, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const fig = root.querySelector<HTMLElement>("figure.padprn");
  if (!fig) return () => {};
  const { part, input, output } = lookup(fig);
  const ds = fig.dataset;
  const s: State = {
    model: (ds.model as ModelName) ?? "base",
    strategy: (ds.strategy as Strategy) ?? "fixed",
    clip: Number(ds.clip),
    k: Number(ds.k),
    pct: Number(ds.pct),
  };
  const clip = input("clip");
  const param = input("param");

  const syncParam = () => {
    const pl = paramLabel(s);
    part("ptext").textContent = pl.text;
    param.min = String(pl.min);
    param.max = String(pl.max);
    param.step = String(pl.step);
    param.value = String(pl.current);
    param.disabled = s.strategy === "none";
  };

  const draw = () => {
    const p = planOf(s);
    const pl = paramLabel(s);
    output("clip").textContent = clipText(s.clip);
    clip.setAttribute("aria-valuetext", clipValuetext(s.clip));
    output("param").textContent = pl.value;
    param.setAttribute("aria-valuetext", pl.valuetext);
    fig.dataset.cut = String(p.kept < N_CTX);
    part("strip").innerHTML = strip(p);
    part("chart").innerHTML = chart(s, p);
    part("readout").innerHTML = readout(s, p);
    for (const b of fig.querySelectorAll<HTMLButtonElement>("button[name]")) {
      const on = b.name === "model" ? b.value === s.model : b.value === s.strategy;
      b.setAttribute("aria-pressed", String(on));
    }
  };
  const { schedule, cancel } = frameScheduler(draw);

  const readInputs = () => {
    const c = Number(clip.value);
    if (Number.isFinite(c)) s.clip = Math.min(CLIP.max, Math.max(CLIP.min, c));
    const v = Number(param.value);
    if (Number.isFinite(v) && s.strategy === "fixed") s.k = v;
    if (Number.isFinite(v) && s.strategy === "percent") s.pct = v;
  };

  const onClick = (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[name]");
    if (!b || !fig.contains(b)) return;
    if (b.name === "model" && MODELS.includes(b.value as ModelName)) s.model = b.value as ModelName;
    else if (b.name === "strategy") {
      s.strategy = b.value as Strategy;
      syncParam();
    } else return;
    schedule();
  };
  const onInput = () => {
    readInputs();
    schedule();
  };

  fig.addEventListener("click", onClick);
  clip.addEventListener("input", onInput);
  param.addEventListener("input", onInput);
  enableControls(fig);
  // The browser may have restored slider positions on reload; start from them.
  readInputs();
  syncParam();
  draw();
  return () => {
    cancel();
    fig.removeEventListener("click", onClick);
    clip.removeEventListener("input", onInput);
    param.removeEventListener("input", onInput);
  };
}
