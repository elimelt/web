// Browser side of the NUMA placement figure. Thread chips drag between cores
// and page blocks between the nodes' DRAM; a click on a block, or Enter on it,
// moves it to the other node, and arrow keys move a focused chip from core to
// core. Every move re-evaluates the fluid model and redraws.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { CORES, NODES, START, clonePlacement, evaluate, firstTouch, interleave, moveBlock, moveThread, serialInit, type Placement } from "./model";
import { LAYOUTS, inside, summary, svg, table, type Geometry } from "./render";

type Drag = { kind: "chip"; i: number } | { kind: "block"; d: number; b: number };

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.numa-placement");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const plots: [HTMLElement, Geometry][] = [
    [part("wide"), LAYOUTS.wide],
    [part("narrow"), LAYOUTS.narrow],
  ];
  let place: Placement = clonePlacement(START);
  /** Selector of the element to focus after a redraw. */
  let refocus = "";
  let drag: { item: Drag; el: SVGGElement; svg: SVGSVGElement; g: Geometry; x0: number; y0: number; moved: boolean; id: number } | null = null;

  const draw = () => {
    const r = evaluate(place);
    for (const [el, g] of plots) {
      el.innerHTML = svg(g, place, r);
      if (refocus && el.offsetParent !== null) el.querySelector<SVGGElement>(refocus)?.focus();
    }
    part("summary").textContent = summary(r);
    const wrap = part("table");
    wrap.innerHTML = `<div class="table-container">${table(place, r)}</div>`;
  };
  const { schedule, cancel } = frameScheduler(draw);

  const apply = (next: Placement, focus = "") => {
    place = next;
    refocus = focus;
    schedule();
  };

  const itemOf = (el: Element): Drag | null => {
    const chip = el.closest(".np-chip");
    if (chip) return { kind: "chip", i: Number(chip.getAttribute("data-thread")) };
    const block = el.closest(".np-block");
    if (block) return { kind: "block", d: Number(block.getAttribute("data-set")), b: Number(block.getAttribute("data-block")) };
    return null;
  };
  const selector = (it: Drag) => (it.kind === "chip" ? `.np-chip[data-thread="${it.i}"]` : `.np-block[data-set="${it.d}"][data-block="${it.b}"]`);

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const target = event.target as Element;
    const item = itemOf(target);
    if (!item) return;
    const host = event.currentTarget as HTMLElement;
    const svgEl = host.querySelector("svg")!;
    const g = host === plots[0][0] ? plots[0][1] : plots[1][1];
    const p = svgPoint(svgEl, event);
    if (!p) return;
    const el = target.closest<SVGGElement>(".np-chip, .np-block")!;
    drag = { item, el, svg: svgEl, g, x0: p.x, y0: p.y, moved: false, id: event.pointerId };
    svgEl.setPointerCapture(event.pointerId);
    el.classList.add("np-dragging");
    event.preventDefault();
  };

  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const p = svgPoint(drag.svg, event);
    if (!p) return;
    const dx = p.x - drag.x0;
    const dy = p.y - drag.y0;
    if (Math.hypot(dx, dy) > 3) drag.moved = true;
    drag.el.setAttribute("transform", `translate(${dx.toFixed(1)} ${dy.toFixed(1)})`);
  };

  const onUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { item, g, moved } = drag;
    const p = svgPoint(drag.svg, event);
    drag.el.removeAttribute("transform");
    drag.el.classList.remove("np-dragging");
    drag = null;
    if (!p) return;
    if (item.kind === "chip") {
      const core = g.core.findIndex((r) => inside(r, p.x, p.y, 4));
      if (moved && core >= 0) apply(moveThread(place, item.i, core), selector(item));
      else schedule();
    } else {
      const node = moved ? g.node.findIndex((r) => inside(r, p.x, p.y)) : 1 - place.pages[item.d][item.b];
      if (node >= 0) apply(moveBlock(place, item.d, item.b, node), selector(item));
      else schedule();
    }
  };

  const onCancel = () => {
    if (!drag) return;
    drag.el.removeAttribute("transform");
    drag.el.classList.remove("np-dragging");
    drag = null;
  };

  const onKey = (event: KeyboardEvent) => {
    const item = itemOf(event.target as Element);
    if (!item) return;
    if (item.kind === "chip") {
      const dir = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
      if (!dir) return;
      event.preventDefault();
      // Skip cores that are already full.
      for (let step = 1; step < CORES; step++) {
        const core = (place.core[item.i] + dir * step + CORES) % CORES;
        const next = moveThread(place, item.i, core);
        if (next !== place) return apply(next, selector(item));
      }
    } else if (["Enter", " ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
      event.preventDefault();
      apply(moveBlock(place, item.d, item.b, (place.pages[item.d][item.b] + 1) % NODES), selector(item));
    }
  };

  const onButton = (event: MouseEvent) => {
    const button = (event.target as Element).closest("button");
    if (!button) return;
    const actions: Record<string, () => Placement> = {
      first: () => firstTouch(place),
      interleave: () => interleave(place),
      serial: () => serialInit(place),
      reset: () => clonePlacement(START),
    };
    if (actions[button.name]) apply(actions[button.name]());
  };

  for (const [el] of plots) {
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    el.addEventListener("keydown", onKey);
  }
  figure.addEventListener("click", onButton);
  enableControls(figure);
  draw();

  return () => {
    for (const [el] of plots) {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
      el.removeEventListener("keydown", onKey);
    }
    figure.removeEventListener("click", onButton);
    cancel();
  };
}
