// Browser side of the counter predictor figure. Pointing at a column, or
// moving with the arrow keys in a focused row group, reads both counters at
// that execution; typing a pattern reruns both counters on it.

import { enableControls, frameScheduler, svgPoint } from "../../shared/dom";
import { FRESH, LENGTH, parsePattern, presets } from "./model";
import { BAND, G, groupSvg, patternSummary, place, readout } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.cp");
  if (!figure) return () => {};
  const out = figure.querySelector<HTMLElement>('[data-part="readout"]')!;
  const hint = out.textContent ?? "";
  const user = figure.querySelector<HTMLElement>(".cp-user")!;
  const input = user.querySelector<HTMLInputElement>('input[name="pattern"]')!;
  const form = user.querySelector<HTMLFormElement>("form")!;
  const error = user.querySelector<HTMLElement>('[data-part="error"]')!;
  const summary = user.querySelector<HTMLElement>('[data-part="summary"]')!;
  let userOutcomes = "";

  const data = (group: HTMLElement) => {
    const key = group.dataset.key!;
    return key === "user" ? { outcomes: userOutcomes, start: FRESH } : { outcomes: presets[key].outcomes, start: presets[key].start };
  };

  let active: HTMLElement | null = null;
  let column: number | null = null;
  const draw = () => {
    for (const rect of figure.querySelectorAll<SVGRectElement>('[data-part="cursor"]')) {
      const on = column !== null && rect.closest(".cp-group") === active;
      rect.setAttribute("visibility", on ? "visible" : "hidden");
      if (on) {
        const at = place(column!, Number(rect.closest("svg")?.dataset.per) || LENGTH);
        rect.setAttribute("x", at.x.toFixed(1));
        rect.setAttribute("y", String(at.y));
      }
    }
    out.textContent = active && column !== null ? readout(data(active).outcomes, data(active).start, column) : hint;
  };
  const { schedule, cancel } = frameScheduler(draw);

  const prepare = (group: HTMLElement) => {
    for (const svg of group.querySelectorAll<SVGSVGElement>("svg")) svg.tabIndex = 0;
  };

  const rerun = () => {
    const parsed = parsePattern(input.value);
    if (!parsed.ok) {
      error.textContent = parsed.error;
      return;
    }
    error.textContent = "";
    userOutcomes = parsed.outcomes;
    user.querySelector<HTMLElement>('[data-part="plot"]')!.innerHTML = groupSvg(userOutcomes, FRESH, "Your pattern");
    prepare(user);
    summary.textContent = patternSummary(userOutcomes);
    schedule();
  };

  const onMove = (e: PointerEvent) => {
    const svg = (e.target as Element).closest?.("svg");
    const group = svg?.closest<HTMLElement>(".cp-group");
    if (!svg || !group) return;
    const p = svgPoint(svg as SVGSVGElement, e);
    if (!p) return;
    const per = Number((svg as SVGSVGElement).dataset.per) || LENGTH;
    const col = Math.floor((p.x - G.left) / G.col);
    const band = Math.floor(p.y / BAND);
    const i = band * per + col;
    const next = col >= 0 && col < per && i >= 0 && i < LENGTH ? i : null;
    if (group === active && next === column) return;
    active = next === null ? null : group;
    column = next;
    schedule();
  };
  const onLeave = (e: PointerEvent) => {
    if ((e.target as Element).closest(".cp-group")?.contains(document.activeElement)) return;
    active = null;
    column = null;
    schedule();
  };
  const onKey = (e: KeyboardEvent) => {
    const group = (e.target as Element).closest<HTMLElement>(".cp-group");
    if (!group || !(e.target instanceof SVGSVGElement)) return;
    const at = group === active && column !== null ? column : 0;
    let i: number;
    if (e.key === "ArrowRight") i = Math.min(LENGTH - 1, at + 1);
    else if (e.key === "ArrowLeft") i = Math.max(0, at - 1);
    else if (e.key === "Home") i = 0;
    else if (e.key === "End") i = LENGTH - 1;
    else return;
    e.preventDefault();
    active = group;
    column = i;
    schedule();
  };
  const onFocus = (e: FocusEvent) => {
    if (!(e.target instanceof SVGSVGElement)) return;
    active = (e.target as Element).closest<HTMLElement>(".cp-group");
    column = 0;
    schedule();
  };
  const onBlur = (e: FocusEvent) => {
    if (!(e.target instanceof SVGSVGElement)) return;
    active = null;
    column = null;
    schedule();
  };
  const onSubmit = (e: Event) => e.preventDefault();

  for (const group of figure.querySelectorAll<HTMLElement>(".cp-group")) {
    group.addEventListener("pointerleave", onLeave);
    prepare(group);
  }
  figure.addEventListener("pointermove", onMove);
  figure.addEventListener("keydown", onKey);
  figure.addEventListener("focusin", onFocus);
  figure.addEventListener("focusout", onBlur);
  input.addEventListener("input", rerun);
  form.addEventListener("submit", onSubmit);
  enableControls(figure);
  // Browsers restore typed text on reload and Back, so read the field first.
  rerun();

  return () => {
    cancel();
    for (const group of figure.querySelectorAll<HTMLElement>(".cp-group")) group.removeEventListener("pointerleave", onLeave);
    figure.removeEventListener("pointermove", onMove);
    figure.removeEventListener("keydown", onKey);
    figure.removeEventListener("focusin", onFocus);
    figure.removeEventListener("focusout", onBlur);
    input.removeEventListener("input", rerun);
    form.removeEventListener("submit", onSubmit);
  };
}
