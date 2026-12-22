// Browser side of the GFS append and write figure: clicking a replica's strip
// (or Enter on a focused strip) cycles the failures at that offset, and the
// whole run is simulated again.

import { frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { CHUNK, MAX_ATTEMPTS, simulate } from "./model";
import { details, initialState, mibAt, queue, strips, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.gfs-append-faults");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  let state: State = initialState(figure.dataset.preset);
  let refocus: number | null = null;

  const draw = () => {
    const run = simulate(state.ops, state.faults);
    part("strips").innerHTML = strips(state, run, true);
    part("queue").innerHTML = queue(state, run);
    part("details").innerHTML = details(state, run);
    button("clear").disabled = !state.faults.some((f) => f.count > 0);
    if (refocus !== null) part("strips").querySelector<SVGGElement>(`.gfs-append-faults-strip[data-replica="${refocus}"]`)?.focus();
    refocus = null;
  };
  const { schedule, cancel } = frameScheduler(draw);

  const cycle = (replica: number, at: number) => {
    const faults = state.faults.map((f) => ({ ...f }));
    const f = faults.find((x) => x.replica === replica && x.at === at);
    if (f) f.count = (f.count + 1) % (MAX_ATTEMPTS + 1);
    else faults.push({ replica, at, count: 1 });
    state = { ...state, faults: faults.filter((x) => x.count > 0), cursor: { replica, at } };
    refocus = replica;
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const el = event.target as Element;
    const strip = el.closest<SVGGElement>(".gfs-append-faults-strip");
    if (strip) {
      const svg = strip.ownerSVGElement;
      const pt = svg ? svgPoint(svg, event) : null;
      if (pt) cycle(Number(strip.dataset.replica), mibAt(pt.x));
      return;
    }
    if (el.closest('button[name="clear"]')) {
      state = { ...state, faults: [], cursor: null };
      schedule();
    }
  };
  const onKey = (event: KeyboardEvent) => {
    const strip = (event.target as Element).closest<SVGGElement>(".gfs-append-faults-strip");
    if (!strip) return;
    const replica = Number(strip.dataset.replica);
    const at = state.cursor?.replica === replica ? state.cursor.at : 0;
    const moves: Record<string, number> = { ArrowLeft: at - 1, ArrowRight: at + 1, PageDown: at - 8, PageUp: at + 8, Home: 0, End: CHUNK - 1 };
    if (event.key in moves) {
      state = { ...state, cursor: { replica, at: Math.max(0, Math.min(CHUNK - 1, moves[event.key])) } };
      refocus = replica;
      schedule();
    } else if (event.key === "Enter" || event.key === " ") {
      cycle(replica, at);
    } else return;
    event.preventDefault();
  };
  const onFocus = (event: FocusEvent) => {
    const strip = (event.target as Element).closest<SVGGElement>(".gfs-append-faults-strip");
    if (!strip || refocus !== null) return;
    const replica = Number(strip.dataset.replica);
    if (state.cursor?.replica === replica) return;
    state = { ...state, cursor: { replica, at: state.cursor?.at ?? 0 } };
    refocus = replica;
    schedule();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  figure.addEventListener("focusin", onFocus);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    figure.removeEventListener("focusin", onFocus);
    cancel();
  };
}
