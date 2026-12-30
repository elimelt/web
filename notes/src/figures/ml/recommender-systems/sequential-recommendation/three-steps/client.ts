// Browser side: pick a reader below, click books above to edit what they like.

import { define, eachFrame, part } from "#lib/figure.ts";
import { STATES, toggle } from "./model.ts";
import { START, hint, sums, svg, type State } from "./render.ts";

define("three-steps", (root) => {
  const plot = part(root, "plot");
  let s: State = { ...START };
  const draw = eachFrame(() => {
    const at = document.activeElement?.closest<SVGGElement>("[data-book], [data-reader]");
    const key = at && plot.contains(at) ? (at.dataset.book ? `[data-book="${at.dataset.book}"]` : `[data-reader="${at.dataset.reader}"]`) : null;
    plot.innerHTML = svg(s);
    part(root, "sums").innerHTML = sums(s);
    part(root, "hint").innerHTML = hint(s);
    if (key) plot.querySelector<SVGGElement>(key)?.focus();
  });
  const press = (t: Element): boolean => {
    const book = t.closest<SVGGElement>("[data-book]");
    const reader = t.closest<SVGGElement>("[data-reader]");
    if (book) s = { ...s, g: toggle(s.g, s.who, Number(book.dataset.book)), focus: null };
    else if (reader) s = { ...s, who: Number(reader.dataset.reader) };
    else return false;
    draw();
    return true;
  };
  plot.addEventListener("click", (e) => press(e.target as Element));
  plot.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && press(e.target as Element)) e.preventDefault();
  });
  // Pointing at a book shows its walks; leaving shows the top book's again.
  plot.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse") return;
    const b = (e.target as Element).closest<SVGGElement>("[data-book]");
    const focus = b ? Number(b.dataset.book) : null;
    if (focus !== s.focus) {
      s = { ...s, focus };
      draw();
    }
  });
  plot.addEventListener("pointerleave", () => {
    s = { ...s, focus: null };
    draw();
  });
  plot.classList.add("ts-live");
  return {
    apply(state) {
      s = { g: STATES[state] ?? STATES.start, who: state === "start" ? 0 : 1, focus: null };
      draw();
    },
  };
});
