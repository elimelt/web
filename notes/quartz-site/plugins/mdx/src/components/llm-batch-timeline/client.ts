// Browser side of the LLM batch timeline: reruns the simulation for the policy
// the reader picks and redraws the chart and the summary table.

import { enableControls } from "../../shared/dom";
import type { Policy } from "./model";
import { chartHtml, tableHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lbt");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const chart = figure.querySelector<HTMLElement>('[data-part="chart"]')!;
  const table = figure.querySelector<HTMLElement>('[data-part="table"]')!;
  const buttons = Array.from(figure.querySelectorAll<HTMLButtonElement>('button[name="policy"]'));

  const draw = () => {
    chart.innerHTML = chartHtml(s);
    table.innerHTML = tableHtml(s);
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.value === s.current));
  };
  const onClick = (event: Event) => {
    const b = event.currentTarget as HTMLButtonElement;
    if (b.value === s.current) return;
    s.current = b.value as Policy;
    draw();
  };
  for (const b of buttons) b.addEventListener("click", onClick);
  enableControls(figure);
  return () => {
    for (const b of buttons) b.removeEventListener("click", onClick);
  };
}
