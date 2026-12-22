// Browser side of the MVCC and watch figure: Start, Back and Next move
// through the preset's frames, and a click on a step in the list jumps there.

import { enableControls, lookup } from "../../shared/dom";
import { PRESETS, run } from "./model";
import { headlineHtml, keysHtml, logHtml, presetKey, stripHtml } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.mw");
  if (!figure) return () => {};
  const p = PRESETS[presetKey(figure.dataset.preset)];
  const frames = run(p);
  const last = frames.length - 1;
  let k = last;
  const parts = lookup(figure);
  const head = parts.part("headline"), strip = parts.part("strip"), keys = parts.part("keys"), log = parts.part("log");
  const pos = parts.output("pos");
  const next = parts.button("next"), back = parts.button("back"), reset = parts.button("reset");
  const draw = () => {
    head.innerHTML = headlineHtml(frames, k);
    strip.innerHTML = stripHtml(p, frames, k);
    keys.innerHTML = keysHtml(frames[k]);
    log.innerHTML = logHtml(frames, k);
    for (const b of log.querySelectorAll<HTMLButtonElement>("button")) b.disabled = false;
    pos.textContent = `step ${k} of ${last}`;
    next.disabled = k >= last;
    back.disabled = k <= 0;
    reset.disabled = k === 0;
  };
  const go = (j: number) => {
    k = Math.max(0, Math.min(last, j));
    draw();
  };
  const onNext = () => go(k + 1);
  const onBack = () => go(k - 1);
  const onReset = () => go(0);
  const onLog = (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-step]");
    if (b) go(Number(b.dataset.step));
  };
  next.addEventListener("click", onNext);
  back.addEventListener("click", onBack);
  reset.addEventListener("click", onReset);
  log.addEventListener("click", onLog);
  enableControls(figure);
  draw();
  return () => {
    next.removeEventListener("click", onNext);
    back.removeEventListener("click", onBack);
    reset.removeEventListener("click", onReset);
    log.removeEventListener("click", onLog);
  };
}
