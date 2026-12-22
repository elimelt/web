// Browser side of the Dynamo versions figure: item buttons write through a
// coordinator, the partition divider is dragged (or moved with the arrow
// keys) between the node columns, and the clock limit replays the history.

import { frameScheduler, lookup } from "../../shared/dom";
import { NODES, simulate, START_OPS, type Op } from "./model";
import { dag, head, nodes, readout, START, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.dynamo-vector-versions");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let state: State = { ...START, ops: [...START.ops] };
  let refocus: string | null = null;
  let dragging = false;

  const draw = () => {
    const world = simulate(state.ops, state.limit);
    part("nodes").innerHTML = nodes(world, false);
    part("head").innerHTML = head(state, false);
    part("dag").innerHTML = dag(world);
    part("readout").innerHTML = readout(world);
    const scroller = part("dag");
    scroller.scrollLeft = scroller.scrollWidth;
    if (refocus) figure.querySelector<HTMLElement>(refocus)?.focus();
    refocus = null;
  };
  const { schedule, cancel } = frameScheduler(draw);
  const push = (op: Op) => {
    state = { ...state, ops: [...state.ops, op] };
    schedule();
  };
  const currentSplit = () => simulate(state.ops, state.limit).split;
  const moveSplit = (at: number) => {
    const v = Math.max(0, Math.min(NODES.length, at));
    if (v === currentSplit()) return;
    refocus = ".dynamo-vector-versions-cut";
    push({ kind: "split", at: v });
  };
  const gapAt = (clientX: number): number => {
    let best = 0;
    let bestD = Infinity;
    for (const g of part("nodes").querySelectorAll<HTMLElement>(".dynamo-vector-versions-gap")) {
      const r = g.getBoundingClientRect();
      const d = Math.abs(clientX - (r.left + r.width / 2));
      if (d < bestD) {
        bestD = d;
        best = Number(g.dataset.gap);
      }
    }
    return best;
  };

  const onClick = (event: MouseEvent) => {
    const el = event.target as Element;
    const item = el.closest<HTMLButtonElement>(".dynamo-vector-versions-item");
    if (item) {
      const node = Number(item.dataset.node);
      const name = item.dataset.item!;
      refocus = `.dynamo-vector-versions-item[data-node="${node}"][data-item="${name}"]`;
      push({ kind: "write", node, item: name, add: item.getAttribute("aria-pressed") !== "true" });
      return;
    }
    const gap = el.closest<HTMLElement>(".dynamo-vector-versions-gap");
    if (gap && !el.closest(".dynamo-vector-versions-cut")) {
      moveSplit(Number(gap.dataset.gap));
      return;
    }
    const button = el.closest<HTMLButtonElement>("button");
    if (!button || !figure.contains(button)) return;
    if (button.name === "undo" && state.ops.length > START_OPS.length) {
      refocus = state.ops.length - 1 > START_OPS.length ? 'button[name="undo"]' : 'button[name="reset"]';
      state = { ...state, ops: state.ops.slice(0, -1) };
      schedule();
    } else if (button.name === "reset") {
      refocus = 'button[name="reset"]';
      state = { ...state, ops: [...START_OPS] };
      schedule();
    }
  };
  const onChange = (event: Event) => {
    const select = event.target as HTMLSelectElement;
    if (select.name !== "limit") return;
    refocus = 'select[name="limit"]';
    state = { ...state, limit: Number(select.value) };
    schedule();
  };
  const onDown = (event: PointerEvent) => {
    if (!(event.target as Element).closest(".dynamo-vector-versions-cut")) return;
    event.preventDefault();
    dragging = true;
    part("nodes").setPointerCapture(event.pointerId);
  };
  const onMove = (event: PointerEvent) => {
    if (dragging) moveSplit(gapAt(event.clientX));
  };
  const onUp = (event: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (part("nodes").hasPointerCapture(event.pointerId)) part("nodes").releasePointerCapture(event.pointerId);
  };
  const onKey = (event: KeyboardEvent) => {
    if (!(event.target as Element).closest(".dynamo-vector-versions-cut")) return;
    const s = currentSplit();
    const moves: Record<string, number> = { ArrowLeft: s - 1, ArrowDown: s - 1, ArrowRight: s + 1, ArrowUp: s + 1, Home: 0, End: NODES.length };
    if (!(event.key in moves)) return;
    event.preventDefault();
    moveSplit(moves[event.key]);
  };

  const nodesEl = part("nodes");
  figure.addEventListener("click", onClick);
  figure.addEventListener("change", onChange);
  nodesEl.addEventListener("pointerdown", onDown);
  nodesEl.addEventListener("pointermove", onMove);
  nodesEl.addEventListener("pointerup", onUp);
  nodesEl.addEventListener("pointercancel", onUp);
  nodesEl.addEventListener("keydown", onKey);
  // The first draw renders every control enabled, apart from Undo at the start.
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("change", onChange);
    nodesEl.removeEventListener("pointerdown", onDown);
    nodesEl.removeEventListener("pointermove", onMove);
    nodesEl.removeEventListener("pointerup", onUp);
    nodesEl.removeEventListener("pointercancel", onUp);
    nodesEl.removeEventListener("keydown", onKey);
    cancel();
  };
}
