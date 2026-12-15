// Browser side of the DDP overlap figure: the buttons choose the bucket size
// whose recorded step is replayed.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { keyOf, type Key } from "./model";
import { chartHtml, readoutHtml } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ddpo");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let key: Key = keyOf(figure.dataset.key);
  const { schedule, cancel } = frameScheduler(() => {
    figure.dataset.key = key;
    part("chart").innerHTML = chartHtml(key);
    part("readout").innerHTML = readoutHtml(key);
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="cap"]')) b.setAttribute("aria-pressed", String(b.value === key));
  });
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="cap"]');
    if (!b || !figure.contains(b)) return;
    const next = keyOf(b.value);
    if (next === key) return;
    key = next;
    schedule();
  };
  figure.addEventListener("click", onClick);
  enableControls(figure);
  return () => {
    cancel();
    figure.removeEventListener("click", onClick);
  };
}
