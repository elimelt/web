// Browser side of the multikernel shootdown tree: drag a core onto a new
// parent (or pick it and its parent with Enter), and the schedule, the
// timeline and the comparison are recomputed from the model.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { reparent, ROOT, schedule, size, TOPO } from "./model";
import { compare, corePos, initialState, R, startTree, summary, table, timeline, topologies, type Comparison, type Layout, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.msk");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const topo = part("topo");
  const slowest = input("slowest");
  const occ = input("occ");
  let state: State = initialState(figure.dataset.start ?? "unicast");
  state.order = slowest.checked ? "slowest" : "attached";
  state.costs.occupancy = Number(occ.value);
  let cache: { occ: number; cmp: Comparison } | null = null;

  const draw = () => {
    const active = document.activeElement as Element | null;
    const focusedCore = active?.closest?.(".msk-core")?.getAttribute("data-core");
    const focusedLoad = active instanceof HTMLButtonElement && active.name === "load" ? active.value : null;
    const sch = schedule(TOPO, state.costs, state.tree, state.order);
    if (!cache || cache.occ !== state.costs.occupancy) cache = { occ: state.costs.occupancy, cmp: compare(state, sch) };
    const cmp = { ...cache.cmp, mine: sch.completion };
    topo.innerHTML = topologies(state, sch);
    part("timeline").innerHTML = timeline(state, sch, cmp);
    const wrap = document.createElement("div");
    wrap.className = "table-container";
    wrap.innerHTML = table(cmp);
    part("table").replaceChildren(wrap);
    for (const b of part("table").querySelectorAll("button")) b.disabled = false;
    part("summary").textContent = summary(state, sch, cmp);
    part("status").textContent = state.status;
    output("occ-out").value = `${state.costs.occupancy} cycles`;
    if (focusedCore) visibleSvg().querySelector<SVGGElement>(`.msk-core[data-core="${focusedCore}"]`)?.focus();
    if (focusedLoad) part("table").querySelector<HTMLButtonElement>(`button[value="${focusedLoad}"]`)?.focus();
  };
  const { schedule: redraw, cancel } = frameScheduler(draw);

  const moveTo = (core: number, parent: number) => {
    const edit = reparent(state.tree, core, parent);
    if (edit.ok) {
      state.tree = edit.tree;
      state.status = `Core ${parent} now sends to core ${core}.`;
    } else state.status = edit.why;
    state.picked = null;
  };

  const choose = (core: number) => {
    if (state.picked === null) {
      if (core === ROOT) state.status = "Core 0 starts the shootdown. Pick another core to move.";
      else {
        state.picked = core;
        state.status = `Moving core ${core}: choose its new parent, or press Escape.`;
      }
    } else if (state.picked === core) {
      state.picked = null;
      state.status = "";
    } else moveTo(state.picked, core);
    redraw();
  };

  // ---- Dragging.
  let drag: { core: number; pointer: number; x0: number; y0: number; moved: boolean; target: number | null; ghost: SVGLineElement | null } | null = null;
  // Both layouts are in the page; CSS shows one.
  const visibleSvg = (): SVGSVGElement =>
    [...topo.querySelectorAll<SVGSVGElement>("svg")].find((el) => el.getBoundingClientRect().width > 0) ?? topo.querySelector("svg")!;
  const svgEl = visibleSvg;
  const layout = (): Layout => (visibleSvg().getAttribute("data-layout") as Layout) ?? "row";
  const coreAt = (x: number, y: number): number | null => {
    for (let v = 0; v < size(TOPO); v++) {
      const p = corePos(v, layout());
      if (Math.hypot(p.x - x, p.y - y) <= R + 6) return v;
    }
    return null;
  };

  const onDown = (event: PointerEvent) => {
    const g = (event.target as Element).closest(".msk-core");
    if (!g || event.button !== 0) return;
    const core = Number(g.getAttribute("data-core"));
    const p = svgPoint(svgEl(), event);
    if (!p) return;
    drag = { core, pointer: event.pointerId, x0: p.x, y0: p.y, moved: false, target: null, ghost: null };
    topo.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const onMove = (event: PointerEvent) => {
    if (!drag || drag.pointer !== event.pointerId) {
      const g = (event.target as Element).closest(".msk-core");
      const hot = g ? Number(g.getAttribute("data-core")) : null;
      if (hot !== state.hot && !drag) {
        state.hot = hot;
        redraw();
      }
      return;
    }
    const p = svgPoint(svgEl(), event);
    if (!p) return;
    if (!drag.moved && Math.hypot(p.x - drag.x0, p.y - drag.y0) < 6) return;
    if (drag.core === ROOT) return;
    drag.moved = true;
    const svg = svgEl();
    if (!drag.ghost || !svg.contains(drag.ghost)) {
      drag.ghost = document.createElementNS("http://www.w3.org/2000/svg", "line");
      drag.ghost.setAttribute("class", "msk-ghost");
      const c = corePos(drag.core, layout());
      drag.ghost.setAttribute("x1", String(c.x));
      drag.ghost.setAttribute("y1", String(c.y));
      svg.append(drag.ghost);
    }
    drag.ghost.setAttribute("x2", String(p.x));
    drag.ghost.setAttribute("y2", String(p.y));
    const target = coreAt(p.x, p.y);
    if (target !== drag.target) {
      svg.querySelector(".msk-target")?.classList.remove("msk-target");
      drag.target = target;
      if (target !== null && target !== drag.core) svg.querySelector(`.msk-core[data-core="${target}"]`)?.classList.add("msk-target");
    }
  };

  const onUp = (event: PointerEvent) => {
    if (!drag || drag.pointer !== event.pointerId) return;
    const d = drag;
    drag = null;
    if (topo.hasPointerCapture(event.pointerId)) topo.releasePointerCapture(event.pointerId);
    d.ghost?.remove();
    if (!d.moved) return choose(d.core);
    if (d.target !== null && d.target !== d.core) moveTo(d.core, d.target);
    else state.status = "Drop the core on the core that should send it the message.";
    redraw();
  };

  const onLeave = () => {
    if (!drag && state.hot !== null) {
      state.hot = null;
      redraw();
    }
  };

  const onKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest(".msk-core");
    if (g && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      choose(Number(g.getAttribute("data-core")));
    } else if (event.key === "Escape" && state.picked !== null) {
      state.picked = null;
      state.status = "";
      redraw();
    }
  };

  const onFocus = (event: FocusEvent) => {
    const g = (event.target as Element).closest?.(".msk-core");
    const hot = g ? Number(g.getAttribute("data-core")) : null;
    if (hot !== state.hot) {
      state.hot = hot;
      redraw();
    }
  };

  const onInput = (event: Event) => {
    const t = event.target as HTMLInputElement;
    if (t.name === "slowest") state.order = t.checked ? "slowest" : "attached";
    else if (t.name === "occ") state.costs = { ...state.costs, occupancy: Number(t.value) };
    else return;
    redraw();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="load"]');
    if (!b) return;
    state.tree = startTree(b.value, state.costs);
    state.picked = null;
    state.status = b.value === "best" ? "Loaded the fastest tree for the current costs." : "";
    redraw();
  };

  topo.addEventListener("pointerdown", onDown);
  topo.addEventListener("pointermove", onMove);
  topo.addEventListener("pointerup", onUp);
  topo.addEventListener("pointercancel", onUp);
  topo.addEventListener("pointerleave", onLeave);
  topo.addEventListener("keydown", onKey);
  topo.addEventListener("focusin", onFocus);
  figure.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();

  return () => {
    topo.removeEventListener("pointerdown", onDown);
    topo.removeEventListener("pointermove", onMove);
    topo.removeEventListener("pointerup", onUp);
    topo.removeEventListener("pointercancel", onUp);
    topo.removeEventListener("pointerleave", onLeave);
    topo.removeEventListener("keydown", onKey);
    topo.removeEventListener("focusin", onFocus);
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
    cancel();
  };
}
