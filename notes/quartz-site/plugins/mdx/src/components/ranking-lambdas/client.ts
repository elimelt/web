// Browser side of the ranking-metrics and lambda figure: moves documents up
// and down, switches the preset order and the cutoff k, and recomputes the
// metrics and the RankNet / LambdaRank pushes after each change.

import { enableControls, lookup } from "../../shared/dom";
import { PRESETS, orderFromString, move, type Doc } from "./model";
import { metricTiles, readout, rows } from "./view";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rlam");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let order: Doc[] = orderFromString(figure.dataset.order ?? PRESETS.mixed.order);
  let k = Number(figure.dataset.k ?? 5);

  const press = (attr: string, value: string | null) => {
    for (const b of figure.querySelectorAll<HTMLButtonElement>(`button[${attr}]`)) {
      b.setAttribute("aria-pressed", String(b.getAttribute(attr) === value));
    }
  };

  const draw = (focus?: { doc: string; dir: string }) => {
    part("metrics").innerHTML = metricTiles(order, k);
    part("list").innerHTML = rows(order, k, true);
    part("readout").innerHTML = readout(order, k);
    if (focus) {
      const sel = `button[data-doc="${focus.doc}"][data-move="${focus.dir}"]`;
      const target = figure.querySelector<HTMLButtonElement>(sel);
      const other = figure.querySelector<HTMLButtonElement>(`button[data-doc="${focus.doc}"]:not(:disabled)`);
      (target && !target.disabled ? target : other)?.focus();
    }
  };

  const onClick = (event: Event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!button || button.disabled || !figure.contains(button)) return;
    if (button.dataset.move) {
      const i = order.findIndex((d) => d.id === button.dataset.doc);
      order = move(order, i, Number(button.dataset.move));
      press("data-preset", null);
      draw({ doc: button.dataset.doc ?? "", dir: button.dataset.move });
    } else if (button.dataset.preset) {
      const p = PRESETS[button.dataset.preset];
      if (!p) return;
      order = orderFromString(p.order);
      press("data-preset", button.dataset.preset);
      draw();
    } else if (button.dataset.k) {
      k = Number(button.dataset.k);
      press("data-k", button.dataset.k);
      draw();
    }
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
