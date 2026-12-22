// Browser side of the pivot-choice figure. The page already holds the run in
// which every pivot is the first nonzero entry of its column; this enables
// the candidate entries and the arithmetic buttons. Choosing a candidate
// keeps the earlier choices, replaces this one and drops the later ones, so
// the next column waits for the reader's choice.

import { enableControls, lookup } from "../../shared/dom";
import { arithOf, firstPicks, makeView, presetOf, result, resultTone, stages, type View } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rr");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const key = presetOf(figure.dataset.preset);
  const start = arithOf(figure.dataset.arith, key);
  let view: View = makeView(key, start, firstPicks(key, start));

  const draw = (focus?: { k: string; i: string }) => {
    part("stages").innerHTML = stages(view, true);
    const res = part("result");
    res.textContent = result(view);
    res.dataset.tone = resultTone(view);
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="arith"]')) b.setAttribute("aria-pressed", String(b.value === view.arith));
    if (focus) part("stages").querySelector<HTMLButtonElement>(`button[data-k="${focus.k}"][data-i="${focus.i}"]`)?.focus();
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "arith") {
      if (b.value === view.arith) return;
      view = makeView(key, b.value === "exact" ? "exact" : "sig3", view.picks);
      draw();
      return;
    }
    const k = b.dataset.k;
    const i = b.dataset.i;
    if (k === undefined || i === undefined) return;
    if (view.picks[Number(k)] === Number(i)) return;
    view = makeView(key, view.arith, [...view.picks.slice(0, Number(k)), Number(i)]);
    draw({ k, i });
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  return () => figure.removeEventListener("click", onClick);
}
