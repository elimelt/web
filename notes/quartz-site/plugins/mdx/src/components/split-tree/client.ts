// Browser side of the split tree: dragging or clicking in a bar moves that
// call's divider, arrow keys move a focused divider, and the tree, the level
// sums and the meters are redrawn from the model.

import { frameScheduler, svgPoint } from "../../shared/dom";
import { build, setSplit, type Node, type Ratios, type Tree } from "./model";
import { extrapolate, readout, svg, unit } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.split-tree");
  if (!figure) return () => {};
  const plot = figure.querySelector<HTMLElement>('[data-part="plot"]')!;
  const out = figure.querySelector<HTMLElement>('[data-part="readout"]')!;
  const extra = figure.querySelector<HTMLElement>('[data-part="extra"]')!;
  const reset = figure.querySelector<HTMLButtonElement>('button[name="reset"]')!;
  let ratios: Ratios = {};
  let tree: Tree = build(ratios);
  let active: string | null = null;
  let dragging: { node: Node; id: number } | null = null;
  let focusPath: string | null = null;

  const draw = () => {
    const keep = focusPath;
    tree = build(ratios);
    plot.innerHTML = svg(tree, false, active);
    out.innerHTML = readout(tree);
    extra.innerHTML = extrapolate(tree);
    if (keep !== null) {
      plot.querySelector<SVGGElement>(`.split-tree-div[data-path="${keep}"]`)?.focus({ preventScroll: true });
      focusPath = keep;
    }
  };
  const frame = frameScheduler(draw);
  const nodeAt = (path: string) => tree.nodes.find((n) => n.path === path);

  /** The element boundary nearest the pointer, inside the node. */
  const splitAt = (node: Node, event: PointerEvent): number | null => {
    const el = plot.querySelector<SVGSVGElement>("svg");
    const p = el && svgPoint(el, event);
    if (!p) return null;
    return Math.round(p.x / unit) - node.lo;
  };

  const apply = (node: Node, s: number) => {
    const m = node.hi - node.lo;
    const left = Math.min(m - 1, Math.max(1, s));
    if (left === node.split && node.own) return;
    ratios = setSplit(ratios, node, left);
    frame.schedule();
  };

  const onDown = (event: PointerEvent) => {
    const target = (event.target as Element).closest("[data-path]");
    if (!target) return;
    const node = nodeAt(target.getAttribute("data-path")!);
    if (!node || node.hi - node.lo < 2) return;
    event.preventDefault();
    active = node.path;
    focusPath = null;
    dragging = { node, id: event.pointerId };
    plot.setPointerCapture(event.pointerId);
    const s = splitAt(node, event);
    if (s !== null) apply(node, s);
    else frame.schedule();
  };
  const onMove = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== dragging.id) return;
    const s = splitAt(dragging.node, event);
    if (s !== null) apply(dragging.node, s);
  };
  const onUp = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== dragging.id) return;
    dragging = null;
    active = null;
    frame.schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest(".split-tree-div");
    if (!g) return;
    const node = nodeAt(g.getAttribute("data-path")!);
    if (!node) return;
    const m = node.hi - node.lo;
    const step = event.shiftKey ? Math.max(1, Math.round(m / 8)) : 1;
    let s: number | null = null;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") s = node.split - step;
    else if (event.key === "ArrowRight" || event.key === "ArrowUp") s = node.split + step;
    else if (event.key === "Home") s = 1;
    else if (event.key === "End") s = m - 1;
    else if (event.key === "PageDown") s = node.split - Math.max(1, Math.round(m / 4));
    else if (event.key === "PageUp") s = node.split + Math.max(1, Math.round(m / 4));
    if (s === null) return;
    event.preventDefault();
    focusPath = node.path;
    active = node.path;
    apply(node, s);
  };
  // A redraw replaces the focused divider, so look once the redraw is done.
  let blurTimer = 0;
  const onFocusOut = () => {
    clearTimeout(blurTimer);
    blurTimer = window.setTimeout(() => {
      if (plot.contains(document.activeElement)) return;
      focusPath = null;
      if (!dragging && active !== null) {
        active = null;
        frame.schedule();
      }
    }, 50);
  };
  const onReset = () => {
    ratios = {};
    active = null;
    focusPath = null;
    frame.schedule();
  };

  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("keydown", onKey);
  plot.addEventListener("focusout", onFocusOut);
  reset.addEventListener("click", onReset);
  reset.disabled = false;
  draw();

  return () => {
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("keydown", onKey);
    plot.removeEventListener("focusout", onFocusOut);
    reset.removeEventListener("click", onReset);
    frame.cancel();
    clearTimeout(blurTimer);
  };
}
