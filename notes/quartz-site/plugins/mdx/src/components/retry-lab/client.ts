// Browser side of the retry lab: the reader drops or delivers each request
// and reply on the diagram (click, or Enter or Space on a focused arrow) and
// picks the server's semantics; the diagram, the caller's view and the
// outlined bin are recomputed from the model.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { type Mode } from "./model";
import { dists, initialState, ladder, NARROW_PX, outcome, W, W_NARROW } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rtl");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const s = initialState({ mode: figure.dataset.mode });

  const draw = () => {
    const active = document.activeElement as Element | null;
    const focused = active && figure.contains(active) ? active.closest(".rtl-msg") : null;
    const key = focused ? `.rtl-msg[data-send="${focused.getAttribute("data-send")}"][data-kind="${focused.getAttribute("data-kind")}"]` : null;
    part("ladder").innerHTML = ladder(s, figure.clientWidth < NARROW_PX ? W_NARROW : W, true);
    part("outcome").innerHTML = outcome(s);
    part("dists").innerHTML = dists(s);
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="mode"]')) b.setAttribute("aria-pressed", String(b.value === s.mode));
    figure.dataset.mode = s.mode;
    if (key) {
      // The arrow may be gone (a send that no longer happens); fall back to the nearest one before it.
      const el = figure.querySelector<SVGGElement>(key) ?? [...figure.querySelectorAll<SVGGElement>(".rtl-msg")].pop();
      el?.focus();
    }
  };
  const { schedule, cancel } = frameScheduler(draw);

  const flip = (el: Element | null): boolean => {
    const g = el?.closest(".rtl-msg");
    if (!g || !figure.contains(g)) return false;
    const i = Number(g.getAttribute("data-send"));
    const kind = g.getAttribute("data-kind") as "req" | "rep";
    s.drops[kind][i] = !s.drops[kind][i];
    schedule();
    return true;
  };
  const onClick = (event: Event) => {
    const target = event.target as Element;
    const b = target.closest<HTMLButtonElement>('button[name="mode"]');
    if (b && figure.contains(b)) {
      s.mode = b.value as Mode;
      schedule();
      return;
    }
    flip(target);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (!(event.target as Element).closest(".rtl-msg")) return;
    if (flip(event.target as Element)) event.preventDefault();
  };

  // The build renders the wide diagram; a narrow figure redraws it with a
  // narrower coordinate system so the labels stay legible.
  let narrow: boolean | null = null;
  const ro = new ResizeObserver(() => {
    const now = figure.clientWidth < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      schedule();
    }
  });
  ro.observe(figure);

  enableControls(figure);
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
