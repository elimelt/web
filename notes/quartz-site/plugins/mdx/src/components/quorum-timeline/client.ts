// Browser side of the quorum timeline's interactive copy (preset "five"):
// each follower's lane label is a switch; pressing it, or Enter or Space on
// it, stops or restarts that follower, and the diagram, legend and readout
// are recomputed from the model. The static copies need no script.

import { frameScheduler, lookup } from "../../shared/dom";
import { FIVE } from "./model";
import { fiveBody, NARROW_PX, W, W_NARROW } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>('figure.qt[data-preset="five"]');
  if (!figure) return () => {};
  const s = { ...FIVE, rtts: [...FIVE.rtts], down: [...FIVE.down] };
  const holder = document.createElement("div");
  const width = () => (figure.clientWidth < NARROW_PX ? W_NARROW : W);

  const draw = () => {
    const active = document.activeElement as Element | null;
    const focused = active && figure.contains(active) ? active.closest(".qt-toggle")?.getAttribute("data-member") : null;
    holder.innerHTML = fiveBody(s, true, width());
    const { part } = lookup(holder);
    const mine = lookup(figure);
    mine.part("plot").innerHTML = part("plot").innerHTML;
    mine.part("legend").innerHTML = part("legend").innerHTML;
    mine.part("readout").innerHTML = part("readout").innerHTML;
    if (focused) figure.querySelector<SVGGElement>(`.qt-toggle[data-member="${focused}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const toggle = (el: Element | null) => {
    const g = el?.closest(".qt-toggle");
    if (!g || !figure.contains(g)) return false;
    const m = Number(g.getAttribute("data-member"));
    s.down[m - 1] = !s.down[m - 1];
    schedule();
    return true;
  };
  const onClick = (event: Event) => {
    toggle(event.target as Element);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (toggle(event.target as Element)) event.preventDefault();
  };

  // The build renders the wide layout; a narrow figure redraws with a
  // narrower coordinate system so the text stays legible.
  let narrow: boolean | null = null;
  const ro = new ResizeObserver(() => {
    const now = figure.clientWidth < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      schedule();
    }
  });
  ro.observe(figure);

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  draw();
  return () => {
    cancel();
    ro.disconnect();
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
  };
}
