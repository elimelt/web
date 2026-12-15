// Browser side of the ASLR bits figure: switch between the PIE and non-PIE
// samples, click a region to leak its address (click it again, or Clear, to
// undo), and pick the target whose guessing odds the last line shows.

import { enableControls, lookup } from "../../shared/dom";
import { KEYS, type Key } from "./model";
import { linksHtml, oddsHtml, rowsHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.asb");
  if (!figure) return () => {};
  const { part, output, button } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="target"]');
  if (!select) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const clear = button("clear");

  const draw = () => {
    part("rows").innerHTML = rowsHtml(s);
    part("links").textContent = linksHtml(s);
    output("odds").innerHTML = oddsHtml(s);
    clear.disabled = s.leak === null;
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button.asb-seg")) b.setAttribute("aria-pressed", String(b.name === `bin-${s.bin}`));
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.name.startsWith("leak-")) {
      const i = KEYS.indexOf(b.name.slice(5) as Key);
      s.leak = s.leak === i ? null : i;
    } else if (b.name === "clear") s.leak = null;
    else if (b.name === "bin-pie" || b.name === "bin-nopie") s.bin = b.name === "bin-pie" ? "pie" : "nopie";
    else return;
    draw();
    // The rows were redrawn: keep keyboard focus on the row that was pressed.
    if (b.name.startsWith("leak-")) figure.querySelector<HTMLButtonElement>(`button[name="${b.name}"]`)?.focus();
  };
  const onTarget = () => {
    const i = KEYS.indexOf(select.value as Key);
    if (i >= 0) s.target = i;
    output("odds").innerHTML = oddsHtml(s);
  };

  figure.addEventListener("click", onClick);
  select.addEventListener("change", onTarget);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    select.removeEventListener("change", onTarget);
  };
}
