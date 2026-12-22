// Browser side of the SparseK projection figure: dragging a bar (or the arrow
// keys on its handle) moves one score, the steppers change k and the window,
// and every change re-solves the projection exactly.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { N, RECORDED, Z_MAX, Z_MIN, project } from "./model";
import { geo, initialState, plots, readout, zAtY, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.sparsek-projection");
  if (!figure) return () => {};
  const { part, output, button } = lookup(figure);
  const s: State = initialState({ k: figure.dataset.k, w: figure.dataset.w });
  const plot = part("plot");
  let keyFocus = false;

  const draw = () => {
    const p = project(s.z, s.k);
    plot.innerHTML = plots(s, p);
    part("readout").innerHTML = readout(s, p);
    output("k").value = String(s.k);
    output("w").value = String(s.w);
    button("k-down").disabled = s.k <= 1;
    button("k-up").disabled = s.k >= N - 1;
    button("w-down").disabled = s.w <= 0;
    button("w-up").disabled = s.w >= N;
    if (keyFocus && s.focus !== null) visible()?.querySelector<SVGGElement>(`.sparsek-projection-handle[data-key="${s.focus}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);
  const visible = (): SVGSVGElement | null => [...plot.querySelectorAll<SVGSVGElement>("svg")].find((el) => el.getBoundingClientRect().width > 0) ?? null;
  const clampZ = (z: number) => Math.round(Math.min(Z_MAX, Math.max(Z_MIN, z)) * 100) / 100;

  let dragging: number | null = null;
  const setFromPointer = (event: PointerEvent) => {
    const el = visible();
    const pt = el && svgPoint(el, event);
    if (!pt || dragging === null) return;
    s.z[dragging] = clampZ(zAtY(geo(el.viewBox.baseVal.width), pt.y));
    schedule();
  };
  const onDown = (event: PointerEvent) => {
    const h = (event.target as Element).closest<SVGGElement>(".sparsek-projection-handle");
    if (!h) return;
    event.preventDefault();
    dragging = Number(h.dataset.key);
    s.focus = dragging;
    keyFocus = false;
    plot.setPointerCapture?.(event.pointerId);
    setFromPointer(event);
  };
  const onMove = (event: PointerEvent) => {
    if (dragging !== null) setFromPointer(event);
  };
  const onUp = () => {
    dragging = null;
  };
  const onKey = (event: KeyboardEvent) => {
    const h = (event.target as Element).closest<SVGGElement>(".sparsek-projection-handle");
    if (!h) return;
    const i = Number(h.dataset.key);
    const d = { ArrowUp: 0.1, ArrowRight: 0.1, ArrowDown: -0.1, ArrowLeft: -0.1, PageUp: 1, PageDown: -1 }[event.key];
    if (d === undefined && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    s.z[i] = clampZ(event.key === "Home" ? Z_MIN : event.key === "End" ? Z_MAX : s.z[i] + d!);
    s.focus = i;
    keyFocus = true;
    schedule();
  };
  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.name === "k-down") s.k = Math.max(1, s.k - 1);
    else if (b.name === "k-up") s.k = Math.min(N - 1, s.k + 1);
    else if (b.name === "w-down") s.w = Math.max(0, s.w - 1);
    else if (b.name === "w-up") s.w = Math.min(N, s.w + 1);
    else if (b.name === "reset") {
      s.z = [...RECORDED];
      s.focus = null;
    } else return;
    keyFocus = false;
    schedule();
  };

  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("keydown", onKey);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => {
    cancel();
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("keydown", onKey);
    figure.removeEventListener("click", onClick);
  };
}
