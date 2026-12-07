// Browser side of the tail-bound figure: three buttons choose the variable,
// one slider sets the number of draws n and the other the deviation eps, as a
// fraction of the plotted range so it keeps its place when n changes.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { DISTS, NS, type DistName } from "./model";
import { num } from "../../shared/format";
import { chart, epsAt, facts, readout, scene, type Scene } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.tb");
  if (!figure) return () => {};
  const { input, output, part, button } = lookup(figure);
  const nSlider = input("n");
  const epsSlider = input("eps");
  const names = Object.keys(DISTS) as DistName[];
  let name = (figure.dataset.dist as DistName) || "coin";
  const cache = new Map<string, Scene>();
  const get = (d: DistName, n: number) => {
    const key = `${d}:${n}`;
    let s = cache.get(key);
    if (!s) {
      s = scene(d, n);
      cache.set(key, s);
    }
    return s;
  };
  let shown = "";
  // A preset deviation is shown exactly until the reader moves a control.
  let preset: number | null = figure.dataset.eps ? Number(figure.dataset.eps) : null;

  const draw = () => {
    const n = NS[Number(nSlider.value)];
    const s = get(name, n);
    const eps = preset ?? epsAt(s, Number(epsSlider.value));
    output("n-out").value = String(n);
    output("eps-out").value = num(eps, 3);
    for (const k of names) button(k).setAttribute("aria-pressed", String(k === name));
    figure.dataset.dist = name;
    part("chart").innerHTML = chart(s, eps);
    part("readout").innerHTML = readout(s, eps);
    const f = facts(s);
    if (f !== shown) part("facts").textContent = shown = f;
  };
  const { schedule, cancel } = frameScheduler(draw);
  const handlers = names.map((k) => {
    const h = () => {
      name = k;
      preset = null;
      schedule();
    };
    button(k).addEventListener("click", h);
    return [k, h] as const;
  });
  const onInput = () => {
    preset = null;
    schedule();
  };
  nSlider.addEventListener("input", onInput);
  epsSlider.addEventListener("input", onInput);
  enableControls(figure);
  draw();
  return () => {
    cancel();
    for (const [k, h] of handlers) button(k).removeEventListener("click", h);
    nSlider.removeEventListener("input", onInput);
    epsSlider.removeEventListener("input", onInput);
  };
}
