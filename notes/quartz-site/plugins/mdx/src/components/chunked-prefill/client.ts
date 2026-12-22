// Browser side of the chunked prefill figure. Clicking the prompt's token bar
// adds a cut there, or removes the cut under the pointer; the bar is also a
// keyboard slider whose Enter key does the same at its cursor. Every cut
// reruns the replay and redraws the iterations and the token gaps.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { every, simulate, summarize } from "./model";
import { LAYOUTS, PROMPT, SNAP, initialView, stats, svg, tokX, xTok, type Geometry } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.chunked-prefill");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const plots: [HTMLElement, Geometry][] = [
    [part("wide"), LAYOUTS.wide],
    [part("narrow"), LAYOUTS.narrow],
  ];
  const view = initialView();
  let redrawing = false;

  const draw = () => {
    redrawing = true;
    const res = simulate(view.cuts);
    const s = summarize(view.cuts, res);
    for (const [el, g] of plots) {
      el.innerHTML = svg(g, view, res, s);
      if (view.focus && el.offsetParent !== null) el.querySelector<SVGGElement>(".cp-bar")?.focus();
    }
    part("stats").innerHTML = stats(s);
    redrawing = false;
  };
  const { schedule, cancel } = frameScheduler(draw);

  const flip = (tok: number) => {
    const at = view.cuts.indexOf(tok);
    if (at >= 0) view.cuts = view.cuts.filter((c) => c !== tok);
    else view.cuts = [...view.cuts, tok].sort((a, b) => a - b);
    view.cursor = tok;
    schedule();
  };

  // pointerdown, not click: focusing the element redraws it, and a click whose
  // press and release land on different (redrawn) elements never arrives.
  const onClick = (event: PointerEvent) => {
    if (event.button !== 0) return;
    if (!(event.target as Element).closest(".cp-bar")) return;
    const host = event.currentTarget as HTMLElement;
    const g = host === plots[0][0] ? plots[0][1] : plots[1][1];
    const p = svgPoint(host.querySelector("svg")!, event);
    if (!p) return;
    // A click within 5 px of a cut removes it.
    const near = view.cuts.find((c) => Math.abs(tokX(g, c) - p.x) <= 5);
    view.focus = true;
    flip(near ?? xTok(g, p.x));
  };

  const onKey = (event: KeyboardEvent) => {
    if (!(event.target as Element).closest(".cp-bar")) return;
    const step = event.shiftKey ? 256 : SNAP;
    const max = Math.floor((PROMPT - 1) / SNAP) * SNAP;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") view.cursor = Math.min(max, view.cursor + step);
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") view.cursor = Math.max(SNAP, view.cursor - step);
    else if (event.key === "Home") view.cursor = SNAP;
    else if (event.key === "End") view.cursor = max;
    else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      return flip(view.cursor);
    } else return;
    event.preventDefault();
    schedule();
  };

  const onFocus = (event: FocusEvent) => {
    if ((event.target as Element).closest?.(".cp-bar") && !view.focus) {
      view.focus = true;
      schedule();
    }
  };
  const onBlur = () => {
    if (redrawing) return;
    view.focus = false;
    schedule();
  };

  const onButton = (event: MouseEvent) => {
    const button = (event.target as Element).closest("button");
    if (!button) return;
    if (button.name === "none") view.cuts = [];
    else if (button.name === "even") view.cuts = every(512);
    else return;
    schedule();
  };

  for (const [el] of plots) {
    el.addEventListener("pointerdown", onClick);
    el.addEventListener("keydown", onKey);
    el.addEventListener("focusin", onFocus);
    el.addEventListener("focusout", onBlur);
  }
  figure.addEventListener("click", onButton);
  enableControls(figure);
  draw();

  return () => {
    for (const [el] of plots) {
      el.removeEventListener("pointerdown", onClick);
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("focusin", onFocus);
      el.removeEventListener("focusout", onBlur);
    }
    figure.removeEventListener("click", onButton);
    cancel();
  };
}
