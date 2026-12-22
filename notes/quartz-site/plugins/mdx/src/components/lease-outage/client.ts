// Browser side of the lease outage figure. Outages are edited on the server
// lanes themselves: drag across empty lane to add one, drag an outage to move
// it, drag its edges to resize it, or use the keyboard on a focused lane or
// outage. Every edit reruns the client model and redraws.

import { enableControls, frameScheduler, svgPoint } from "../../shared/dom";
import { EXAMPLE, HORIZON, normalize, simulate, type Outages, type Server } from "./model";
import { logHtml, snap, SNAP, summary, svg, tOf } from "./render";

type Drag =
  | { kind: "new"; server: Server; anchor: number; moved: boolean }
  | { kind: "move"; server: Server; index: number; grab: number; span: [number, number]; moved: boolean }
  | { kind: "edge"; server: Server; index: number; edge: "start" | "end"; moved: boolean };

const copy = (o: Outages): Outages => ({ A: o.A.map((s) => [...s] as [number, number]), B: o.B.map((s) => [...s] as [number, number]) });

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lease-outage");
  if (!figure) return () => {};
  const plot = figure.querySelector<HTMLElement>('[data-part="plot"]')!;
  const summaryEl = figure.querySelector<HTMLElement>('[data-part="summary"]')!;
  const logEl = figure.querySelector<HTMLElement>('[data-part="log"]')!;
  let outages = normalize(EXAMPLE);
  let draft: Outages | null = null;
  let selected: string | null = null;
  let drag: Drag | null = null;
  let refocus: string | null = null;

  const draw = () => {
    const shown = draft ?? outages;
    const run = simulate(normalize(shown));
    plot.innerHTML = svg(shown, run, selected);
    summaryEl.textContent = summary(run);
    logEl.innerHTML = logHtml(run);
    if (refocus) {
      plot.querySelector<SVGElement>(refocus)?.focus();
      refocus = null;
    }
  };
  const { schedule, cancel } = frameScheduler(draw);

  const timeAt = (event: PointerEvent): number | null => {
    const el = plot.querySelector<SVGSVGElement>("svg");
    const p = el && svgPoint(el, event);
    return p ? tOf(p.x) : null;
  };

  /** Commits an edit, merging overlaps, and keeps the edited outage selected if it survives. */
  const commit = (next: Outages, server: Server | null, near: number | null) => {
    outages = normalize(next);
    draft = null;
    selected = null;
    const keep = refocus;
    refocus = null;
    if (server && near !== null) {
      const i = outages[server].findIndex(([a, b]) => near >= a && near <= b);
      if (i >= 0) {
        selected = `${server}${i}`;
        refocus = `.lease-outage-span[data-id="${selected}"]`;
      }
    }
    refocus ??= keep;
    cancel();
    draw();
  };

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const target = event.target as Element;
    const t = timeAt(event);
    if (t === null) return;
    const spanEl = target.closest<SVGGElement>(".lease-outage-span");
    const lane = target.closest<SVGRectElement>(".lease-outage-lane");
    if (spanEl) {
      const server = spanEl.dataset.server as Server;
      const index = Number(spanEl.dataset.index);
      const edge = (target as SVGElement).dataset.edge as "start" | "end" | undefined;
      selected = spanEl.dataset.id!;
      drag = edge
        ? { kind: "edge", server, index, edge, moved: false }
        : { kind: "move", server, index, grab: t, span: [...outages[server][index]] as [number, number], moved: false };
    } else if (lane) {
      drag = { kind: "new", server: lane.dataset.server as Server, anchor: snap(t), moved: false };
    } else return;
    event.preventDefault();
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    schedule();
  };

  const onMove = (event: PointerEvent) => {
    if (!drag) return;
    const t = timeAt(event);
    if (t === null) return;
    const next = copy(outages);
    if (drag.kind === "new") {
      const end = snap(t);
      if (end !== drag.anchor) drag.moved = true;
      if (drag.moved) next[drag.server].push([Math.min(drag.anchor, end), Math.max(drag.anchor, end)]);
    } else if (drag.kind === "move") {
      const len = drag.span[1] - drag.span[0];
      const start = Math.max(0, Math.min(HORIZON - len, snap(drag.span[0] + t - drag.grab)));
      if (start !== drag.span[0]) drag.moved = true;
      next[drag.server][drag.index] = [start, start + len];
    } else {
      const span = next[drag.server][drag.index];
      const v = snap(t);
      if (drag.edge === "start") span[0] = Math.min(v, span[1] - SNAP);
      else span[1] = Math.max(v, span[0] + SNAP);
      drag.moved = true;
    }
    draft = next;
    schedule();
  };

  const onUp = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.kind === "new") {
      const next = draft ?? copy(outages);
      if (!d.moved) next[d.server].push([d.anchor, Math.min(HORIZON, d.anchor + 3 * 3600)]);
      commit(next, d.server, d.anchor + 1);
    } else if (draft) {
      const span = draft[d.server][d.index];
      commit(draft, d.server, (span[0] + span[1]) / 2);
    } else {
      draft = null;
      refocus = `.lease-outage-span[data-id="${selected}"]`;
      schedule();
    }
  };

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as Element;
    const lane = target.closest<SVGRectElement>(".lease-outage-lane");
    const spanEl = target.closest<SVGGElement>(".lease-outage-span");
    if (lane && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      const server = lane.dataset.server as Server;
      const next = copy(outages);
      const last = next[server][next[server].length - 1];
      const start = Math.min(HORIZON - 3 * 3600, last ? last[1] + 3600 : 10 * 3600);
      next[server].push([start, start + 3 * 3600]);
      commit(next, server, start + 1);
      return;
    }
    if (!spanEl) return;
    const server = spanEl.dataset.server as Server;
    const index = Number(spanEl.dataset.index);
    const next = copy(outages);
    const span = next[server][index];
    const step = 1800;
    if (event.key === "Delete" || event.key === "Backspace") {
      next[server].splice(index, 1);
      event.preventDefault();
      refocus = `.lease-outage-lane[data-server="${server}"]`;
      commit(next, null, null);
      return;
    }
    const dir = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!dir) return;
    event.preventDefault();
    if (event.shiftKey) span[1] = Math.max(span[0] + SNAP, Math.min(HORIZON, span[1] + dir * step));
    else {
      const len = span[1] - span[0];
      span[0] = Math.max(0, Math.min(HORIZON - len, span[0] + dir * step));
      span[1] = span[0] + len;
    }
    commit(next, server, (span[0] + span[1]) / 2);
  };

  const onButton = (event: MouseEvent) => {
    const button = (event.target as Element).closest("button");
    if (!button) return;
    if (button.name === "clear") commit({ A: [], B: [] }, null, null);
    else if (button.name === "example") commit(copy(EXAMPLE), null, null);
  };

  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("keydown", onKey);
  figure.addEventListener("click", onButton);
  enableControls(figure);
  draw();
  return () => {
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("keydown", onKey);
    figure.removeEventListener("click", onButton);
    cancel();
  };
}
