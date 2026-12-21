// Browser side of the scheduling figure: the strategy buttons switch between LeastAllocated and
// MostAllocated, the arrows step through the recorded pod sequence, and the rows are recomputed.

import { enableControls, lookup } from "../../shared/dom";
import { SCENARIO } from "./data";
import type { Strategy } from "./model";
import { podHtml, readoutHtml, rowsHtml, type FigState } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.spd");
  if (!figure) return () => {};
  const s: FigState = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const rows = parts.part("rows"), readout = parts.part("readout"), pod = parts.part("pod"), index = parts.part("index");
  const prev = parts.button("prev"), next = parts.button("next");
  const strat = (["LeastAllocated", "MostAllocated"] as Strategy[]).map((t) => [t, parts.button(`strategy-${t}`)] as const);
  const n = SCENARIO.sequence.length;
  const draw = () => {
    rows.innerHTML = rowsHtml(s);
    readout.innerHTML = readoutHtml(s);
    pod.innerHTML = podHtml(s);
    index.textContent = `pod ${s.k + 1} of ${n}`;
    for (const [t, b] of strat) b.setAttribute("aria-pressed", String(t === s.strategy));
    prev.disabled = s.k === 0;
    next.disabled = s.k === n - 1;
  };
  const onPrev = () => { if (s.k > 0) { s.k--; draw(); } };
  const onNext = () => { if (s.k < n - 1) { s.k++; draw(); } };
  const handlers = strat.map(([t, b]) => {
    const h = () => { s.strategy = t; draw(); };
    b.addEventListener("click", h);
    return [b, h] as const;
  });
  prev.addEventListener("click", onPrev);
  next.addEventListener("click", onNext);
  enableControls(figure);
  draw();
  return () => {
    prev.removeEventListener("click", onPrev);
    next.removeEventListener("click", onNext);
    for (const [b, h] of handlers) b.removeEventListener("click", h);
  };
}
