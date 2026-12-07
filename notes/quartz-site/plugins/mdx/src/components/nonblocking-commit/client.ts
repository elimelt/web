// Browser side of the non-blocking commit figure. The protocols are run again
// here for every failure point; selecting a cell shows that run's final
// states in its row and its trace under the rows.

import { enableControls } from "../../shared/dom";
import { PROTOS, strip, type Proto } from "./model";
import { failureKind, rowHtml, traceHtml } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.nbc");
  if (!figure) return () => {};
  const kind = failureKind(figure.dataset.failure);
  const strips = new Map(PROTOS.map((p) => [p, strip(p, kind)]));
  const trace = figure.querySelector<HTMLElement>('[data-part="trace"]')!;

  const select = (proto: Proto, k: number) => {
    const row = figure.querySelector<HTMLElement>(`.nbc-row[data-row="${proto}"]`)!;
    const cells = strips.get(proto)!;
    const fresh = document.createElement("div");
    fresh.innerHTML = rowHtml(proto, cells, k);
    row.querySelector(".nbc-out")!.replaceWith(fresh.querySelector(".nbc-out")!);
    for (const b of row.querySelectorAll<HTMLButtonElement>(".nbc-cell")) b.setAttribute("aria-pressed", String(Number(b.dataset.k) === k));
    trace.innerHTML = traceHtml(proto, kind, cells[k]);
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button.nbc-cell");
    if (!b || !figure.contains(b)) return;
    select(b.dataset.proto as Proto, Number(b.dataset.k));
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  return () => figure.removeEventListener("click", onClick);
}
