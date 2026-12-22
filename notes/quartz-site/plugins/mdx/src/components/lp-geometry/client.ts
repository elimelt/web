// Browser side of the LP geometry figure: the constraint handles and the
// objective arrow are dragged with a pointer or moved with the arrow keys,
// and the region, the optimum and the dual prices are recomputed exactly
// after every move.

import { BOX, clampPt, C_MAX, solve, STEP, type Line, type Pt } from "./model";
import { DIAL, fromScreen, initialState, layers, panel, type State } from "./render";
import { frameScheduler, instancePrefix, lookup, svgPoint } from "../../shared/dom";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lpg");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const svgEl = figure.querySelector<SVGSVGElement>("svg.lpg-svg")!;
  const g = part("layers");
  // The arrow marker id must be unique on the page.
  const markerId = instancePrefix("lpg-arrow");
  svgEl.querySelector("marker")!.id = markerId;
  let st: State = initialState();
  let focus: string | null = null;
  let dragging: string | null = null;

  const draw = () => {
    const s = solve(st.lines, st.c);
    g.innerHTML = layers(st, s, focus, true).replace(/url\(#lpg-arrow\)/g, `url(#${markerId})`);
    part("panel").innerHTML = panel(st, s);
    figure.classList.toggle("lpg-dragging", dragging !== null);
    if (focus && !dragging) g.querySelector<SVGGElement>(`[data-h="${focus}"]`)?.focus();
  };
  const sched = frameScheduler(draw);

  const setPoint = (id: string, pt: Pt) => {
    if (id === "c") {
      const c: Pt = [Math.round((pt[0] - DIAL.c[0]) / DIAL.k), Math.round((pt[1] - DIAL.c[1]) / DIAL.k)];
      const cl = (v: number) => Math.max(-C_MAX, Math.min(C_MAX, v));
      const next: Pt = [cl(c[0]), cl(c[1])];
      if (next[0] || next[1]) st = { ...st, c: next };
    } else {
      const i = Number(id[0]);
      const end = id[1] as "p" | "q";
      const other = st.lines[i][end === "p" ? "q" : "p"];
      const p = clampPt(pt[0], pt[1]);
      if (p[0] === other[0] && p[1] === other[1]) return;
      st = { ...st, lines: st.lines.map((l, k) => (k === i ? { ...l, [end]: p } : l)) };
    }
    sched.schedule();
  };

  let shift: { i: number; start: Pt; line: Line } | null = null;
  const onDown = (event: PointerEvent) => {
    const h = (event.target as Element).closest<SVGGElement>(".lpg-handle");
    const con = (event.target as Element).closest<SVGGElement>(".lpg-con");
    if (!h && !con) return;
    event.preventDefault();
    if (!h) {
      const p = svgPoint(svgEl, event);
      if (!p) return;
      const i = Number(con!.dataset.line);
      shift = { i, start: fromScreen(p.x, p.y), line: st.lines[i] };
      dragging = `L${i}`;
      focus = null;
      svgEl.setPointerCapture(event.pointerId);
      return;
    }
    dragging = h.dataset.h!;
    focus = dragging;
    svgEl.setPointerCapture(event.pointerId);
    sched.schedule();
  };
  const onMove = (event: PointerEvent) => {
    if (!dragging) return;
    const p = svgPoint(svgEl, event);
    if (!p) return;
    const pt = fromScreen(p.x, p.y);
    if (shift) {
      // Translate both points by the same grid step, as far as the box allows.
      const { i, start, line } = shift;
      const snap = (v: number) => Math.round(v / STEP) * STEP;
      let dx = snap(pt[0] - start[0]);
      let dy = snap(pt[1] - start[1]);
      dx = Math.min(Math.max(dx, -Math.min(line.p[0], line.q[0])), BOX - Math.max(line.p[0], line.q[0]));
      dy = Math.min(Math.max(dy, -Math.min(line.p[1], line.q[1])), BOX - Math.max(line.p[1], line.q[1]));
      const moved: Line = { p: [line.p[0] + dx, line.p[1] + dy], q: [line.q[0] + dx, line.q[1] + dy] };
      st = { ...st, lines: st.lines.map((l, k) => (k === i ? moved : l)) };
      sched.schedule();
    } else setPoint(dragging, pt);
  };
  const onUp = (event: PointerEvent) => {
    if (!dragging) return;
    dragging = null;
    shift = null;
    if (svgEl.hasPointerCapture(event.pointerId)) svgEl.releasePointerCapture(event.pointerId);
    sched.schedule();
  };
  const onKey = (event: KeyboardEvent) => {
    const h = (event.target as Element).closest<SVGGElement>(".lpg-handle");
    if (!h) return;
    const d: Record<string, Pt> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const mv = d[event.key];
    if (!mv) return;
    event.preventDefault();
    const id = h.dataset.h!;
    focus = id;
    if (id === "c") {
      const next: Pt = [st.c[0] + mv[0], st.c[1] + mv[1]];
      if (Math.abs(next[0]) <= C_MAX && Math.abs(next[1]) <= C_MAX && (next[0] || next[1])) st = { ...st, c: next };
      sched.schedule();
    } else {
      const cur = st.lines[Number(id[0])][id[1] as "p" | "q"];
      setPoint(id, [cur[0] + mv[0] * STEP, cur[1] + mv[1] * STEP]);
    }
  };
  const onFocus = (event: FocusEvent) => {
    const h = (event.target as Element).closest<SVGGElement>(".lpg-handle");
    if (h) focus = h.dataset.h!;
  };
  const onReset = () => {
    st = initialState();
    sched.schedule();
  };

  svgEl.addEventListener("pointerdown", onDown);
  svgEl.addEventListener("pointermove", onMove);
  svgEl.addEventListener("pointerup", onUp);
  svgEl.addEventListener("pointercancel", onUp);
  svgEl.addEventListener("keydown", onKey);
  svgEl.addEventListener("focusin", onFocus);
  button("reset").addEventListener("click", onReset);
  button("reset").disabled = false;
  draw();
  return () => {
    svgEl.removeEventListener("pointerdown", onDown);
    svgEl.removeEventListener("pointermove", onMove);
    svgEl.removeEventListener("pointerup", onUp);
    svgEl.removeEventListener("pointercancel", onUp);
    svgEl.removeEventListener("keydown", onKey);
    svgEl.removeEventListener("focusin", onFocus);
    button("reset").removeEventListener("click", onReset);
    sched.cancel();
  };
}
