// Browser side of the RC scope: freehand drawing of the input on the screen
// (pointer or keyboard), the R and C menus on the schematic, and the starting
// shapes. Every change recomputes the output and the dial.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { analyse, N, shapes, stroke, V_MAX } from "./model";
import { dial, initialState, iOf, readout, screen, vOf, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rc-scope");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const rSel = figure.querySelector<HTMLSelectElement>('select[name="r"]')!;
  const cSel = figure.querySelector<HTMLSelectElement>('select[name="c"]')!;
  const state: State = initialState();
  state.r = Number(rSel.value);
  state.c = Number(cSel.value);

  const draw = () => {
    const focused = document.activeElement?.classList.contains("rcs-screen");
    const a = analyse(state.u, state.r * state.c);
    part("screen").innerHTML = screen(state, a);
    part("dial").innerHTML = dial(state, a);
    part("read").innerHTML = readout(state, a);
    if (focused) part("screen").querySelector<SVGSVGElement>(".rcs-screen")?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  let last: { i: number; v: number } | null = null;
  const at = (event: PointerEvent) => {
    const svg = part("screen").querySelector<SVGSVGElement>(".rcs-screen");
    const p = svg && svgPoint(svg, event);
    return p ? { i: iOf(p.x), v: Math.max(-V_MAX, Math.min(V_MAX, vOf(p.y))) } : null;
  };
  const onDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const p = at(event);
    if (!p) return;
    event.preventDefault();
    part("screen").setPointerCapture(event.pointerId);
    state.u = stroke(state.u, p.i, p.v, p.i, p.v);
    state.pen = { i: Math.max(0, Math.min(N - 1, Math.round(p.i))), v: p.v };
    last = p;
    schedule();
  };
  const onMove = (event: PointerEvent) => {
    if (!last) return;
    const p = at(event);
    if (!p) return;
    state.u = stroke(state.u, last.i, last.v, p.i, p.v);
    state.pen = { i: Math.max(0, Math.min(N - 1, Math.round(p.i))), v: p.v };
    last = p;
    schedule();
  };
  const onUp = () => {
    last = null;
  };

  const onKey = (event: KeyboardEvent) => {
    if (!(event.target as Element).classList?.contains("rcs-screen")) return;
    const pen = state.pen;
    const dv = 0.25;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      pen.v = Math.max(-V_MAX, Math.min(V_MAX, pen.v + (event.key === "ArrowUp" ? dv : -dv)));
      state.u = stroke(state.u, pen.i, pen.v, pen.i, pen.v);
    } else if (event.key === "ArrowRight") {
      const to = Math.min(N - 1, pen.i + (event.shiftKey ? 2 : 10));
      state.u = stroke(state.u, pen.i, pen.v, to, pen.v);
      pen.i = to;
    } else if (event.key === "ArrowLeft") {
      pen.i = Math.max(0, pen.i - (event.shiftKey ? 2 : 10));
      pen.v = state.u[pen.i];
    } else if (event.key === "Home") {
      pen.i = 0;
      pen.v = state.u[0];
    } else return;
    event.preventDefault();
    schedule();
  };

  const onChange = (event: Event) => {
    const el = event.target as HTMLSelectElement;
    if (el.name === "r") state.r = Number(el.value);
    else if (el.name === "c") state.c = Number(el.value);
    else return;
    schedule();
  };
  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="shape"]');
    if (!b || !shapes[b.value]) return;
    state.u = shapes[b.value].make();
    state.pen = { i: 0, v: state.u[0] };
    schedule();
  };

  const scr = part("screen");
  scr.addEventListener("pointerdown", onDown);
  scr.addEventListener("pointermove", onMove);
  scr.addEventListener("pointerup", onUp);
  scr.addEventListener("pointercancel", onUp);
  scr.addEventListener("keydown", onKey);
  figure.addEventListener("change", onChange);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();

  return () => {
    scr.removeEventListener("pointerdown", onDown);
    scr.removeEventListener("pointermove", onMove);
    scr.removeEventListener("pointerup", onUp);
    scr.removeEventListener("pointercancel", onUp);
    scr.removeEventListener("keydown", onKey);
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("click", onClick);
    cancel();
  };
}
