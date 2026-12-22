// Browser side of the radio floor plan: dragging or arrow keys move a radio;
// the hearing graph and pair labels follow at once, and the three protocol
// simulations rerun once per frame.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { classify, clampX, clampY, cloneScene, PRESETS, type Scene } from "./model";
import { pairsHtml, runAll, SCALE, svg, tableHtml } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.radio-floorplan");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const plot = part("svg");
  const select = figure.querySelector<HTMLSelectElement>('select[name="preset"]')!;
  let scene: Scene = cloneScene(PRESETS[figure.dataset.preset ?? "cells"]?.scene ?? PRESETS.cells.scene);
  let dragging: { id: string; pointer: number; dx: number; dy: number } | null = null;
  let focusId: string | null = null;
  let refocus: string | null = null;

  const drawPlan = () => {
    const pairs = classify(scene);
    plot.innerHTML = svg(scene, pairs, focusId);
    part("pairs").innerHTML = pairsHtml(scene, pairs);
    if (refocus) plot.querySelector<SVGGElement>(`[data-id="${refocus}"]`)?.focus({ preventScroll: true });
    refocus = null;
  };
  const sims = frameScheduler(() => {
    part("table").innerHTML = tableHtml(scene, runAll(scene));
  });
  const plan = frameScheduler(drawPlan);

  const moveTo = (id: string, x: number, y: number) => {
    const n = scene.nodes.find((k) => k.id === id);
    if (!n) return;
    n.x = Math.round(clampX(x) * 2) / 2;
    n.y = Math.round(clampY(y) * 2) / 2;
    plan.schedule();
    sims.schedule();
  };

  const svgEl = () => plot.querySelector<SVGSVGElement>("svg")!;

  const onDown = (event: PointerEvent) => {
    const g = (event.target as Element).closest<SVGGElement>(".radio-floorplan-node");
    if (!g) return;
    const pt = svgPoint(svgEl(), event);
    const n = scene.nodes.find((k) => k.id === g.dataset.id);
    if (!pt || !n) return;
    event.preventDefault();
    dragging = { id: n.id, pointer: event.pointerId, dx: n.x - pt.x / SCALE, dy: n.y - pt.y / SCALE };
    focusId = n.id;
    plot.setPointerCapture(event.pointerId);
    figure.dataset.dragging = "1";
  };
  const onMove = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== dragging.pointer) return;
    const pt = svgPoint(svgEl(), event);
    if (pt) moveTo(dragging.id, pt.x / SCALE + dragging.dx, pt.y / SCALE + dragging.dy);
  };
  const onUp = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== dragging.pointer) return;
    dragging = null;
    delete figure.dataset.dragging;
    plan.schedule();
  };
  const onKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest<SVGGElement>(".radio-floorplan-node");
    if (!g) return;
    const step = event.shiftKey ? 5 : 1;
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const mv = d[event.key];
    if (!mv) return;
    event.preventDefault();
    const n = scene.nodes.find((k) => k.id === g.dataset.id)!;
    focusId = refocus = n.id;
    moveTo(n.id, n.x + mv[0], n.y + mv[1]);
  };
  const onPreset = () => {
    scene = cloneScene(PRESETS[select.value]?.scene ?? PRESETS.cells.scene);
    focusId = null;
    plan.schedule();
    sims.schedule();
  };

  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("keydown", onKey);
  select.addEventListener("change", onPreset);
  enableControls(figure);
  if (select.value !== figure.dataset.preset) onPreset();

  return () => {
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("keydown", onKey);
    select.removeEventListener("change", onPreset);
    plan.cancel();
    sims.cancel();
  };
}
