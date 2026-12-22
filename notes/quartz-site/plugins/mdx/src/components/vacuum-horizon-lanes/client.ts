// Browser side of the vacuum horizon figure: the reader drags session times
// and the VACUUM marker, or changes a session's level, database or whether it
// writes; the simulation reruns and every lane, the heap and the report are
// redrawn.

import { enableControls, frameScheduler, svgPoint } from "../../shared/dom";
import { clampSession, simulate, T, type Db, type Level } from "./model";
import { axisSvg, heap, initialState, laneSvg, report, tOf, updaterSvg, type State } from "./render";

type Handle = "begin" | "query" | "write" | "end" | "vacuum";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.vacuum-horizon-lanes");
  if (!figure) return () => {};
  const part = (n: string) => figure.querySelector<HTMLElement>(`[data-part="${n}"]`)!;
  const rows = part("rows");
  let state: State = initialState();
  let focus: string | null = null;
  let drag: { session: number; handle: Handle; svg: SVGSVGElement; pointer: number } | null = null;

  // Back and forward navigation can restore earlier control values.
  state.sessions = state.sessions.map((s, i) => {
    const level = figure.querySelector<HTMLSelectElement>(`select[name=level][data-session="${i}"]`)!.value as Level;
    const db = figure.querySelector<HTMLSelectElement>(`select[name=db][data-session="${i}"]`)!.value as Db;
    const writes = figure.querySelector<HTMLInputElement>(`input[name=writes][data-session="${i}"]`)!.checked;
    return { ...s, level, db, write: writes ? (s.write ?? Math.min(s.query + 10, s.end - 1)) : null };
  });

  const draw = () => {
    const o = simulate(state.sessions, state.vacuum);
    part("updater").innerHTML = updaterSvg(state, o);
    state.sessions.forEach((_, i) => (part(`lane${i}`).innerHTML = laneSvg(state, o, i)));
    part("axis").innerHTML = axisSvg(state, o);
    part("heap").innerHTML = heap(o);
    part("report").innerHTML = report(state, o);
    if (focus) rows.querySelector<SVGGElement>(focus)?.focus();
    focus = null;
  };
  const frame = frameScheduler(draw);

  const selector = (session: number, handle: Handle) =>
    handle === "vacuum" ? `[data-handle="vacuum"]` : `[data-session="${session}"][data-handle="${handle}"]`;

  const set = (session: number, handle: Handle, t: number) => {
    if (handle === "vacuum") state = { ...state, vacuum: Math.max(0, Math.min(T, Math.round(t))) };
    else {
      const sessions = state.sessions.slice();
      sessions[session] = clampSession(sessions[session], handle, t);
      state = { ...state, sessions };
    }
    focus = selector(session, handle);
    frame.schedule();
  };
  const current = (session: number, handle: Handle): number =>
    handle === "vacuum" ? state.vacuum : (state.sessions[session][handle] ?? 0);

  const onDown = (event: PointerEvent) => {
    const g = (event.target as Element).closest<SVGGElement>("[data-handle]");
    const svg = g?.closest("svg");
    if (!g || !svg || event.button !== 0) return;
    event.preventDefault();
    drag = { session: Number(g.dataset.session ?? -1), handle: g.dataset.handle as Handle, svg, pointer: event.pointerId };
    svg.setPointerCapture(event.pointerId);
    g.focus();
  };
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const p = svgPoint(drag.svg, event);
    if (p) set(drag.session, drag.handle, tOf(p.x));
  };
  const onUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    if (drag.svg.hasPointerCapture(event.pointerId)) drag.svg.releasePointerCapture(event.pointerId);
    drag = null;
  };
  const onKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest<SVGGElement>("[data-handle]");
    if (!g) return;
    const session = Number(g.dataset.session ?? -1);
    const handle = g.dataset.handle as Handle;
    const now = current(session, handle);
    const to = ({ ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, PageDown: now - 10, PageUp: now + 10, Home: 0, End: T } as Record<string, number>)[event.key];
    if (to === undefined) return;
    event.preventDefault();
    set(session, handle, to);
  };
  const onChange = (event: Event) => {
    const el = event.target as HTMLInputElement | HTMLSelectElement;
    const i = Number(el.dataset.session);
    if (Number.isNaN(i)) return;
    const sessions = state.sessions.slice();
    const s = sessions[i];
    if (el.name === "level") sessions[i] = { ...s, level: el.value as Level };
    else if (el.name === "db") sessions[i] = { ...s, db: el.value as Db };
    else if (el.name === "writes") {
      const on = (el as HTMLInputElement).checked;
      sessions[i] = on ? clampSession({ ...s, write: s.query }, "write", Math.min(s.query + 10, s.end - 1)) : { ...s, write: null };
    } else return;
    state = { ...state, sessions };
    frame.schedule();
  };

  rows.addEventListener("pointerdown", onDown);
  rows.addEventListener("pointermove", onMove);
  rows.addEventListener("pointerup", onUp);
  rows.addEventListener("pointercancel", onUp);
  rows.addEventListener("keydown", onKey);
  figure.addEventListener("change", onChange);
  enableControls(figure);
  draw();
  return () => {
    rows.removeEventListener("pointerdown", onDown);
    rows.removeEventListener("pointermove", onMove);
    rows.removeEventListener("pointerup", onUp);
    rows.removeEventListener("pointercancel", onUp);
    rows.removeEventListener("keydown", onKey);
    figure.removeEventListener("change", onChange);
    frame.cancel();
  };
}
