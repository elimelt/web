// Browser side of the overload figure's spike view. The reader drags the
// edges of the offered-load profile (or moves them with the arrow keys),
// picks how often clients retry, and picks the admission policy of the second
// row; the simulation reruns for both rows. The load view is static, so mount
// does nothing there.

import { enableControls, frameScheduler, svgPoint } from "../../shared/dom";
import { POLICIES, type PolicyKey, type Result } from "./model";
import { BASE, DUR, HEIGHT, SPIKE_AT, goodputChart, loadChart, normalize, rowText, spikeRun, tOf, vOf, type SpikeState } from "./spike";

type Kind = "base" | "height" | "dur";
const RANGE = { base: BASE, height: HEIGHT, dur: DUR };

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ovl-spike");
  if (!figure) return () => {};
  const svg = figure.querySelector<SVGSVGElement>('[data-part="load"]')!;
  const part = (name: string) => figure.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
  const select = figure.querySelector<HTMLSelectElement>('select[name="policy"]')!;
  const retryButtons = Array.from(figure.querySelectorAll<HTMLButtonElement>('button[name="retries"]'));
  let state: SpikeState = normalize(JSON.parse(figure.dataset.state ?? "{}"));

  let token = 0;
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  };

  const activate = () => {
    for (const h of svg.querySelectorAll<SVGGElement>(".ovl-handle")) {
      h.setAttribute("tabindex", "0");
      h.removeAttribute("aria-disabled");
    }
  };

  const drawLoad = () => {
    const focused = (document.activeElement as Element | null)?.closest?.(".ovl-handle")?.getAttribute("data-handle");
    const tpl = document.createElement("template");
    tpl.innerHTML = loadChart(state);
    const fresh = tpl.content.firstElementChild as SVGSVGElement;
    svg.innerHTML = fresh.innerHTML;
    svg.setAttribute("aria-label", fresh.getAttribute("aria-label") ?? "");
    activate();
    if (focused) svg.querySelector<SVGGElement>(`.ovl-handle[data-handle="${focused}"]`)?.focus();
    for (const b of retryButtons) b.setAttribute("aria-pressed", String(Number(b.value) === state.retries));
  };
  const loadFrame = frameScheduler(drawLoad);

  const drawRow = (row: "none" | "second", policy: PolicyKey, r: Result) => {
    const chart = part(`chart-${row}`);
    chart.innerHTML = goodputChart(state, policy, r, row === "second");
    const text = rowText(state, policy, r);
    chart.setAttribute("aria-label", `Goodput over time, ${POLICIES[policy].label}. ${text}`);
    part(`text-${row}`).innerHTML = text;
  };

  /** Reruns the simulation for the given rows, one per task so the page stays responsive. */
  const simulateRows = (which: ("none" | "second")[], delay = 0) => {
    const my = ++token;
    for (const row of which) part(`chart-${row}`).classList.add("ovl-stale");
    const snap = { ...state };
    const step = (i: number) => {
      if (my !== token || i >= which.length) return;
      const row = which[i];
      const policy = row === "none" ? "none" : snap.policy;
      drawRow(row, policy, spikeRun(snap, policy));
      part(`chart-${row}`).classList.remove("ovl-stale");
      later(() => step(i + 1), 0);
    };
    later(() => step(0), delay);
  };

  const set = (kind: Kind, value: number) => {
    const next = normalize({ ...state, [kind]: value });
    if (next.base === state.base && next.height === state.height && next.dur === state.dur) return false;
    state = next;
    return true;
  };

  let dragging: Kind | null = null;
  const valueAt = (kind: Kind, event: PointerEvent): number | null => {
    const p = svgPoint(svg, event);
    if (!p) return null;
    return kind === "dur" ? tOf(p.x) - SPIKE_AT : vOf(p.y);
  };
  const onDown = (event: PointerEvent) => {
    const h = (event.target as Element).closest<SVGGElement>(".ovl-handle");
    if (!h || h.hasAttribute("aria-disabled")) return;
    dragging = h.getAttribute("data-handle") as Kind;
    svg.setPointerCapture(event.pointerId);
    event.preventDefault();
    h.focus();
  };
  const onMove = (event: PointerEvent) => {
    if (!dragging) return;
    const v = valueAt(dragging, event);
    if (v !== null && set(dragging, v)) {
      loadFrame.schedule();
      for (const row of ["none", "second"]) part(`chart-${row}`).classList.add("ovl-stale");
    }
  };
  const onUp = (event: PointerEvent) => {
    if (!dragging) return;
    dragging = null;
    if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
    simulateRows(["none", "second"]);
  };
  const onKey = (event: KeyboardEvent) => {
    const h = (event.target as Element).closest<SVGGElement>(".ovl-handle");
    if (!h) return;
    const kind = h.getAttribute("data-handle") as Kind;
    const r = RANGE[kind];
    const now = state[kind];
    let v: number;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") v = now + r.step;
    else if (event.key === "ArrowDown" || event.key === "ArrowLeft") v = now - r.step;
    else if (event.key === "PageUp") v = now + 5 * r.step;
    else if (event.key === "PageDown") v = now - 5 * r.step;
    else if (event.key === "Home") v = r.min;
    else if (event.key === "End") v = r.max;
    else return;
    event.preventDefault();
    if (set(kind, v)) {
      drawLoad();
      simulateRows(["none", "second"], 250);
    }
  };
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="retries"]');
    if (!b || Number(b.value) === state.retries) return;
    state = normalize({ ...state, retries: Number(b.value) });
    drawLoad();
    simulateRows(["none", "second"]);
  };
  const onChange = () => {
    state = normalize({ ...state, policy: select.value as PolicyKey });
    simulateRows(["second"]);
  };

  svg.addEventListener("pointerdown", onDown);
  svg.addEventListener("pointermove", onMove);
  svg.addEventListener("pointerup", onUp);
  svg.addEventListener("pointercancel", onUp);
  svg.addEventListener("keydown", onKey);
  figure.addEventListener("click", onClick);
  select.addEventListener("change", onChange);
  enableControls(figure);
  activate();
  // The browser may have restored another policy into the select.
  if (select.value !== state.policy) onChange();
  return () => {
    token++;
    loadFrame.cancel();
    for (const id of timers) window.clearTimeout(id);
    svg.removeEventListener("pointerdown", onDown);
    svg.removeEventListener("pointermove", onMove);
    svg.removeEventListener("pointerup", onUp);
    svg.removeEventListener("pointercancel", onUp);
    svg.removeEventListener("keydown", onKey);
    figure.removeEventListener("click", onClick);
    select.removeEventListener("change", onChange);
  };
}
