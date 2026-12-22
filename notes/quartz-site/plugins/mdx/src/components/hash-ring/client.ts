// Browser side of the hash ring figure. In ring mode the reader drags the
// server points (pointer or arrow keys), sets the point count, adds F and
// hashes again; in table mode the reader picks an entry and gives it to a
// server, or adds F, balances or places by load. Both redraw from the same
// functions render.ts uses at build time.

import { enableControls, frameScheduler, svgPoint } from "../../shared/dom";
import { POINT_STEPS, draggable, nextBalance, ringAct, ringFor, ringInitial, tableAct, tableInitial, type RingAction, type RingState, type TableAction, type TableState } from "./model";
import { ringParts, tableParts } from "./render";

const SPACE = 2 ** 32;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.hr");
  if (!figure) return () => {};
  return figure.dataset.mode === "table" ? mountTable(figure) : mountRing(figure);
}

const part = (figure: HTMLElement, name: string) => figure.querySelector<HTMLElement>(`[data-part="${name}"]`)!;

function mountRing(figure: HTMLElement): () => void {
  const svg = figure.querySelector<SVGSVGElement>("svg.hr-ring")!;
  const slider = figure.querySelector<HTMLInputElement>('input[name="points"]')!;
  const out = figure.querySelector<HTMLOutputElement>('output[name="points-out"]')!;
  const add = figure.querySelector<HTMLButtonElement>('button[name="add"]')!;
  let state: RingState = ringInitial(0);
  // The slider may hold a value restored by back navigation.
  state = ringAct(state, { type: "points", value: POINT_STEPS[Number(slider.value)] ?? 1 });
  let dragging = -1;
  // The SVG holds focusable sliders now, so it is a group rather than an image.
  svg.setAttribute("role", "group");

  const draw = () => {
    const focused = (document.activeElement as Element | null)?.closest?.("[data-server]");
    const keep = focused && svg.contains(focused) ? focused.getAttribute("data-server") : null;
    const p = ringParts(state, true);
    svg.innerHTML = p.svg;
    svg.setAttribute("aria-label", p.label);
    part(figure, "bars").innerHTML = p.bars;
    part(figure, "readout").textContent = p.readout;
    out.value = String(state.points);
    add.textContent = state.added ? "Remove server F" : "Add server F";
    add.setAttribute("aria-pressed", String(state.added));
    figure.classList.toggle("hr-can-drag", draggable(state));
    if (keep !== null) svg.querySelector<SVGGElement>(`[data-server="${keep}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);
  const act = (a: RingAction) => {
    state = ringAct(state, a);
    schedule();
  };

  /** The ring position under the pointer, as a 32-bit hash value. */
  const posAt = (event: PointerEvent): number | null => {
    const pt = svgPoint(svg, event);
    if (!pt) return null;
    const t = (Math.atan2(pt.y - 140, pt.x - 140) + Math.PI / 2) / (Math.PI * 2);
    return (((t % 1) + 1) % 1) * SPACE;
  };

  const onDown = (event: PointerEvent) => {
    const handle = (event.target as Element).closest<SVGGElement>("[data-server]");
    if (!handle || !draggable(state)) return;
    event.preventDefault();
    dragging = Number(handle.dataset.server);
    handle.focus();
    svg.setPointerCapture(event.pointerId);
  };
  const onMove = (event: PointerEvent) => {
    if (dragging < 0) return;
    const pos = posAt(event);
    if (pos !== null) act({ type: "drag", server: dragging, pos });
  };
  const onUp = (event: PointerEvent) => {
    if (dragging < 0) return;
    dragging = -1;
    if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
  };
  const onKey = (event: KeyboardEvent) => {
    const handle = (event.target as Element).closest<SVGGElement>("[data-server]");
    if (!handle) return;
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[event.key];
    if (!step) return;
    event.preventDefault();
    const server = Number(handle.dataset.server);
    const point = ringFor(state).find((p) => p.server === server);
    if (!point) return;
    act({ type: "drag", server, pos: point.pos + ((event.shiftKey ? step * 10 : step) * SPACE) / 360 });
  };
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[name]");
    if (!b || !figure.contains(b)) return;
    if (b.name === "add") act({ type: "add" });
    else if (b.name === "reseed") act({ type: "reseed" });
  };
  const onInput = () => act({ type: "points", value: POINT_STEPS[Number(slider.value)] });

  enableControls(figure);
  draw();
  svg.addEventListener("pointerdown", onDown);
  svg.addEventListener("pointermove", onMove);
  svg.addEventListener("pointerup", onUp);
  svg.addEventListener("pointercancel", onUp);
  svg.addEventListener("keydown", onKey);
  figure.addEventListener("click", onClick);
  slider.addEventListener("input", onInput);
  return () => {
    cancel();
    svg.removeEventListener("pointerdown", onDown);
    svg.removeEventListener("pointermove", onMove);
    svg.removeEventListener("pointerup", onUp);
    svg.removeEventListener("pointercancel", onUp);
    svg.removeEventListener("keydown", onKey);
    figure.removeEventListener("click", onClick);
    slider.removeEventListener("input", onInput);
  };
}

function mountTable(figure: HTMLElement): () => void {
  const svg = figure.querySelector<SVGSVGElement>("svg.hr-ring")!;
  const button = (name: string) => figure.querySelector<HTMLButtonElement>(`.hr-controls button[name="${name}"]`)!;
  let state: TableState = tableInitial();

  const draw = (focus?: string) => {
    const active = document.activeElement as HTMLButtonElement | null;
    const keep = focus ?? (active && figure.contains(active) && active.name ? `button[name="${active.name}"]${active.value ? `[value="${active.value}"]` : ""}` : null);
    const p = tableParts(state, true);
    svg.innerHTML = p.svg;
    svg.setAttribute("aria-label", p.label);
    part(figure, "bars").innerHTML = p.bars;
    part(figure, "strip").innerHTML = p.strip;
    part(figure, "readout").textContent = p.readout;
    button("add").disabled = state.servers > 5;
    button("balance").disabled = nextBalance(state) === null;
    if (keep) {
      const el = figure.querySelector<HTMLButtonElement>(keep);
      if (el && !el.disabled) el.focus();
    }
  };
  const act = (a: TableAction, focus?: string) => {
    state = tableAct(state, a);
    draw(focus);
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[name]");
    if (!b || !figure.contains(b)) return;
    switch (b.name) {
      case "entry":
        act({ type: "select", entry: Number(b.value) });
        break;
      case "assign": {
        const e = state.selected;
        act({ type: "assign", server: Number(b.value) }, `button[name="entry"][value="${e}"]`);
        break;
      }
      case "add":
      case "balance":
      case "place":
      case "reset":
        act({ type: b.name });
        break;
    }
  };

  enableControls(figure);
  draw();
  figure.addEventListener("click", onClick);
  return () => figure.removeEventListener("click", onClick);
}
