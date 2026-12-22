// Browser side of the heap fragmentation figure: clicking or pressing Enter
// on an object marks it dead or live, the request field sets the size, and
// Allocate and Compact change the heap. All three rows are recomputed from
// the model after every change.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { compact, firstFit, HEAP, nextId, place, toggle } from "./model";
import { initialState, parts, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.heap-fragmentation");
  if (!figure) return () => {};
  const { part, input, button } = lookup(figure);
  const free = part("free");
  const freeStats = part("freestats");
  const compactPlot = part("compact");
  const compactStats = part("compactstats");
  const copyPlot = part("copy");
  const copyStats = part("copystats");
  const status = part("status");
  const request = input("request");
  const alloc = button("alloc");
  let state: State = initialState();

  const draw = () => {
    const focused = (document.activeElement as Element | null)?.closest?.(`.heap-fragmentation-obj`)?.getAttribute("data-id");
    const p = parts(state);
    free.innerHTML = p.freeSvg;
    freeStats.innerHTML = p.freeStats;
    compactPlot.innerHTML = p.compactSvg;
    compactStats.innerHTML = p.compactStats;
    copyPlot.innerHTML = p.copySvg;
    copyStats.innerHTML = p.copyStats;
    status.textContent = state.note || "\u00a0";
    alloc.disabled = false;
    if (focused) free.querySelector<SVGGElement>(`[data-id="${focused}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const flip = (id: string) => {
    const o = state.objs.find((x) => x.id === id);
    if (!o) return;
    state = { ...state, objs: toggle(state.objs, id), note: `${o.id} marked ${o.live ? "dead" : "live"}.` };
    schedule();
  };

  const onPlotClick = (event: MouseEvent) => {
    const g = (event.target as Element).closest(".heap-fragmentation-obj");
    const id = g?.getAttribute("data-id");
    if (id) flip(id);
  };
  const onPlotKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const id = (event.target as Element).closest(".heap-fragmentation-obj")?.getAttribute("data-id");
    if (!id) return;
    event.preventDefault();
    flip(id);
  };

  const onRequest = () => {
    const n = Math.round(Number(request.value));
    if (!Number.isFinite(n) || n < 1 || n > HEAP) return;
    state = { ...state, request: n, note: "" };
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b || b.disabled) return;
    if (b.name === "alloc") {
      const at = firstFit(state.objs, state.request);
      if (at === null) {
        state = { ...state, note: `No hole of ${state.request} words: the allocation fails. Compact, or free more objects.` };
      } else {
        const id = nextId(state.objs);
        state = { ...state, objs: place(state.objs, at, state.request, id), note: `Swept the dead objects and allocated ${id} at address ${at}.` };
      }
    } else if (b.name === "compact") {
      const c = compact(state.objs);
      state = { ...state, objs: c.objs, note: `Compacted: moved ${c.words} words; the free space is one hole from ${c.top}.` };
    } else if (b.name === "reset") {
      state = initialState();
      request.value = String(state.request);
    } else return;
    schedule();
  };

  free.addEventListener("click", onPlotClick);
  free.addEventListener("keydown", onPlotKey);
  request.addEventListener("input", onRequest);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => {
    free.removeEventListener("click", onPlotClick);
    free.removeEventListener("keydown", onPlotKey);
    request.removeEventListener("input", onRequest);
    figure.removeEventListener("click", onClick);
    cancel();
  };
}
