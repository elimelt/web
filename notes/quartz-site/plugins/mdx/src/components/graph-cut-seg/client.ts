// Browser side of the graph-cut segmentation figure: pointer strokes or the
// keyboard brush paint seeds, the corner slider sets lambda, and the minimum
// cut is recomputed with the model's push-relabel once per frame.

import { BRUSH, LAMBDA, paint, paintLine, presetSeeds, segment } from "./model";
import { IMG, layers, modeButtons, panel, type Mode } from "./render";
import { frameScheduler, lookup, svgPoint } from "../../shared/dom";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.gcs");
  if (!figure) return () => {};
  const { part, input, output, button } = lookup(figure);
  const svgEl = figure.querySelector<SVGSVGElement>("svg.gcs-svg")!;
  const g = part("layers");
  const slider = input("lambda");
  const { w, h } = IMG;
  let seeds = presetSeeds(w, h);
  let lambda = Number(slider.value) || LAMBDA;
  let mode: Mode = 1;
  let cursor: [number, number] | null = null;
  let last: [number, number] | null = null;
  let painting = false;

  const draw = () => {
    const seg = segment(IMG, seeds, lambda);
    g.innerHTML = layers(seeds, seg, cursor);
    part("panel").innerHTML = panel(seeds, seg);
    output("lambda-out").value = String(lambda);
  };
  const sched = frameScheduler(draw);

  const pixelAt = (event: PointerEvent): [number, number] | null => {
    const p = svgPoint(svgEl, event);
    if (!p) return null;
    return [Math.max(0, Math.min(w - 1, Math.floor(p.x))), Math.max(0, Math.min(h - 1, Math.floor(p.y)))];
  };
  const onDown = (event: PointerEvent) => {
    const px = pixelAt(event);
    if (!px) return;
    event.preventDefault();
    painting = true;
    svgEl.setPointerCapture(event.pointerId);
    paint(seeds, w, h, px[0], px[1], BRUSH, mode);
    last = px;
    cursor = null;
    sched.schedule();
  };
  const onMove = (event: PointerEvent) => {
    if (!painting) return;
    const px = pixelAt(event);
    if (!px || !last || (px[0] === last[0] && px[1] === last[1])) return;
    paintLine(seeds, w, h, last, px, BRUSH, mode);
    last = px;
    sched.schedule();
  };
  const onUp = (event: PointerEvent) => {
    painting = false;
    last = null;
    if (svgEl.hasPointerCapture(event.pointerId)) svgEl.releasePointerCapture(event.pointerId);
  };
  const onKey = (event: KeyboardEvent) => {
    const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    cursor ??= [Math.floor(w / 2), Math.floor(h / 2)];
    const mv = moves[event.key];
    if (mv) {
      event.preventDefault();
      const next: [number, number] = [Math.max(0, Math.min(w - 1, cursor[0] + mv[0])), Math.max(0, Math.min(h - 1, cursor[1] + mv[1]))];
      if (event.shiftKey) paintLine(seeds, w, h, cursor, next, BRUSH, mode);
      cursor = next;
      sched.schedule();
    } else if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      paint(seeds, w, h, cursor[0], cursor[1], BRUSH, mode);
      sched.schedule();
    }
  };
  const onFocus = () => {
    cursor ??= [Math.floor(w / 2), Math.floor(h / 2)];
    sched.schedule();
  };
  const onBlur = () => {
    cursor = null;
    sched.schedule();
  };
  const onInput = () => {
    lambda = Number(slider.value);
    sched.schedule();
  };
  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    if (b.name === "mode") {
      mode = Number(b.value) as Mode;
      part("tools").innerHTML = modeButtons(mode, true);
      part("tools").querySelector<HTMLButtonElement>(`button[value="${mode}"]`)?.focus();
      return;
    }
    if (b.name === "clear") seeds = new Uint8Array(w * h);
    else if (b.name === "reset") seeds = presetSeeds(w, h);
    else return;
    sched.schedule();
  };

  svgEl.addEventListener("pointerdown", onDown);
  svgEl.addEventListener("pointermove", onMove);
  svgEl.addEventListener("pointerup", onUp);
  svgEl.addEventListener("pointercancel", onUp);
  svgEl.addEventListener("keydown", onKey);
  svgEl.addEventListener("focus", onFocus);
  svgEl.addEventListener("blur", onBlur);
  slider.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  svgEl.setAttribute("tabindex", "0");
  svgEl.removeAttribute("aria-disabled");
  slider.disabled = false;
  button("clear").disabled = false;
  button("reset").disabled = false;
  part("tools").innerHTML = modeButtons(mode, true);
  draw();
  return () => {
    svgEl.removeEventListener("pointerdown", onDown);
    svgEl.removeEventListener("pointermove", onMove);
    svgEl.removeEventListener("pointerup", onUp);
    svgEl.removeEventListener("pointercancel", onUp);
    svgEl.removeEventListener("keydown", onKey);
    svgEl.removeEventListener("focus", onFocus);
    svgEl.removeEventListener("blur", onBlur);
    slider.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
    sched.cancel();
  };
}
