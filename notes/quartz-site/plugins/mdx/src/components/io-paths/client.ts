// Browser side of the I/O path explorer: a press on a row shows its stages and
// counters; in the format group, two buttons switch between reading the whole
// table and one column.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { preset, type What } from "./model";
import { panelHtml, rowsHtml } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.iop");
  if (!figure) return () => {};
  const p = preset({ group: figure.dataset.group, what: figure.dataset.what, select: figure.dataset.select });
  const ui = lookup(figure);
  let what: What = p.what;
  let selected = p.select;
  const draw = () => {
    // Redraw the rows only when the variant changes, so a pressed button keeps focus.
    if (figure.dataset.drawn !== what) {
      ui.part("rows").innerHTML = rowsHtml(p.group, what, selected);
      figure.dataset.drawn = what;
      enableControls(figure);
    }
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[name='row']")) {
      b.setAttribute("aria-pressed", String(b.value === selected));
    }
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[name='what']")) {
      b.setAttribute("aria-pressed", String(b.value === what));
    }
    ui.part("panel").innerHTML = panelHtml(p.group, what, selected);
  };
  const frame = frameScheduler(draw);
  const onClick = (event: Event) => {
    const b = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "row") selected = b.value;
    else if (b.name === "what") what = b.value === "column" ? "column" : "table";
    else return;
    frame.schedule();
  };
  figure.dataset.drawn = what;
  enableControls(figure);
  figure.addEventListener("click", onClick);
  draw();
  return () => {
    frame.cancel();
    figure.removeEventListener("click", onClick);
  };
}
