// Browser side of the BM25 figure. The reader picks a claim with the buttons
// and a (k1, b) point on the map, by pointer or with the arrow keys on the
// ring; the ranking below is recomputed from the recorded index slice.

import recorded from "../../../../../../content/ml/nlp/reading/information-retrieval-experiments/bm25-figure.json";
import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { num } from "../../shared/format";
import { B_STEPS, bAt, K1_STEPS, k1At, rankMap, type Data } from "./model";
import { cellAt, cells, cx, cy, markerText, queryHtml, ranking, readout } from "./view";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.bm");
  if (!figure) return () => {};
  const data = recorded as unknown as Data;
  const { part } = lookup(figure);
  const svg = figure.querySelector<SVGSVGElement>("svg.bm-map");
  const marker = part("marker") as unknown as SVGGElement;
  if (!svg) return () => {};
  let qid = figure.dataset.qid ?? Object.keys(data.presets)[0];
  let i = Number(figure.dataset.i ?? 9);
  let j = Number(figure.dataset.j ?? 8);
  let dragging = -1;

  const draw = () => {
    const p = data.presets[qid];
    const { html, rank } = ranking(data, p, k1At(i), bAt(j));
    part("list").innerHTML = html;
    part("readout").innerHTML = readout(data, p, k1At(i), bAt(j), rank);
    marker.setAttribute("transform", `translate(${cx(i).toFixed(2)} ${cy(j).toFixed(2)})`);
    marker.setAttribute("aria-valuenow", num(k1At(i), 1));
    marker.setAttribute("aria-valuetext", markerText(i, j, rank));
  };
  const { schedule, cancel } = frameScheduler(draw);
  const moveTo = (ni: number, nj: number) => {
    ni = Math.min(K1_STEPS - 1, Math.max(0, ni));
    nj = Math.min(B_STEPS - 1, Math.max(0, nj));
    if (ni === i && nj === j) return;
    i = ni;
    j = nj;
    schedule();
  };

  const fromPointer = (e: PointerEvent) => {
    const pt = svgPoint(svg, e);
    if (pt) moveTo(...cellAt(pt.x, pt.y));
  };
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    dragging = e.pointerId;
    svg.setPointerCapture(e.pointerId);
    marker.focus({ preventScroll: true });
    fromPointer(e);
    e.preventDefault();
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerId === dragging) fromPointer(e);
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId === dragging) dragging = -1;
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 1;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
      PageUp: [0, 5],
      PageDown: [0, -5],
      Home: [-K1_STEPS, 0],
      End: [K1_STEPS, 0],
    };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    moveTo(i + m[0], j + m[1]);
  };
  const onClick = (e: Event) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('button[name="query"]');
    if (!btn || btn.disabled || !figure.contains(btn) || btn.value === qid) return;
    qid = btn.value;
    const p = data.presets[qid];
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="query"]')) b.setAttribute("aria-pressed", String(b.value === qid));
    part("query").innerHTML = queryHtml(data, p);
    part("cells").innerHTML = cells(rankMap(data, p));
    draw();
  };

  svg.addEventListener("pointerdown", onDown);
  svg.addEventListener("pointermove", onMove);
  svg.addEventListener("pointerup", onUp);
  svg.addEventListener("pointercancel", onUp);
  marker.addEventListener("keydown", onKey);
  figure.addEventListener("click", onClick);
  marker.setAttribute("tabindex", "0");
  marker.removeAttribute("aria-disabled");
  figure.classList.add("bm-live");
  enableControls(figure);
  return () => {
    cancel();
    svg.removeEventListener("pointerdown", onDown);
    svg.removeEventListener("pointermove", onMove);
    svg.removeEventListener("pointerup", onUp);
    svg.removeEventListener("pointercancel", onUp);
    marker.removeEventListener("keydown", onKey);
    figure.removeEventListener("click", onClick);
  };
}
