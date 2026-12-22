// Browser side of the pruning figure. The build already drew the default
// view. When the figure first scrolls into view this fetches the layer's
// recorded inputs and weights (about 230 KB, shared with the quantization
// figure); then dragging across the plot moves both cuts to a new sparsity,
// and the buttons change the comparison group and the column drawn. Each
// change prunes the 2048 x 16 weights by both scores and redoes the multiply.

import { enableControls, frameScheduler, instancePrefix, lookup, svgPoint, whenVisible } from "../../shared/dom";
import pruneData from "../../../../../../content/ml/serving-systems/sparsity-and-pruning/prune-layer.json";
import { DEFAULT_VIEW, M, W, absAt, isNM, parts, type View } from "./draw";
import { levelAt, loadLayer, loudest, type Compete, type Layer, type LayerData, type PruneData } from "./model";

export function mount(root: HTMLElement): () => void {
  const fig = root.querySelector<HTMLElement>("figure.pl");
  if (!fig) return () => {};
  const { part } = lookup(fig);
  const plot = part("plot");
  const P = pruneData as unknown as PruneData;
  const uid = instancePrefix("pl");
  const v: View = { ...DEFAULT_VIEW };
  let L: Layer | null = null;
  let loud = 0;
  let alive = true;
  let dragging = false;

  const draw = () => {
    if (!L) return;
    const handleFocused = document.activeElement?.classList.contains("pl-handle") ?? false;
    const p = parts(L, v, loud, true, uid);
    plot.innerHTML = p.plot;
    part("cols").innerHTML = p.cols;
    part("readout").innerHTML = p.readout;
    part("chips").innerHTML = p.chips;
    if (handleFocused || dragging) plot.querySelector<SVGElement>(".pl-handle")?.focus();
    for (const b of fig.querySelectorAll<HTMLButtonElement>('button[name="compete"]')) b.setAttribute("aria-pressed", String(b.value === v.compete));
  };
  const frame = frameScheduler(draw);

  const setLevel = (lv: number) => {
    if (!L) return;
    const next = Math.max(0, Math.min(L.grid.length - 1, lv));
    if (next !== v.level) {
      v.level = next;
      frame.schedule();
    }
  };
  const levelFromPointer = (e: PointerEvent) => {
    const svg = plot.querySelector<SVGSVGElement>("svg");
    const p = svg && svgPoint(svg, e);
    if (!p || !L) return;
    setLevel(levelAt(L, v.compete, v.col, absAt(Math.max(M.left, Math.min(W - M.right, p.x)))));
  };

  const onClick = (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[name]");
    if (!b || !fig.contains(b) || b.disabled) return;
    if (b.name === "compete") v.compete = b.value as Compete;
    else if (b.name === "col") v.col = Number(b.value);
    else return;
    frame.schedule();
    // the column buttons are redrawn; keep focus on the one pressed
    if (b.name === "col") requestAnimationFrame(() => fig.querySelector<HTMLButtonElement>(`button[name="col"][value="${v.col}"]`)?.focus());
  };
  const onDown = (e: PointerEvent) => {
    if (!L || isNM(v.compete) || !(e.target as Element).closest("svg")) return;
    dragging = true;
    plot.setPointerCapture(e.pointerId);
    e.preventDefault();
    levelFromPointer(e);
  };
  const onMove = (e: PointerEvent) => {
    if (dragging) levelFromPointer(e);
  };
  const onUp = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (plot.hasPointerCapture(e.pointerId)) plot.releasePointerCapture(e.pointerId);
  };
  const onKey = (e: KeyboardEvent) => {
    if (!L || !(e.target as Element).closest(".pl-handle")) return;
    const step: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 2, PageDown: -2 };
    if (e.key in step) setLevel(v.level + step[e.key]);
    else if (e.key === "Home") setLevel(0);
    else if (e.key === "End") setLevel(L.grid.length - 1);
    else return;
    e.preventDefault();
  };

  const stopWatching = whenVisible(fig, (visible) => {
    if (!visible || L) return;
    stopWatching();
    const url = fig.dataset.src || "outlier-layer.json";
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        return res.json() as Promise<LayerData>;
      })
      .then((d) => {
        if (!alive) return;
        L = loadLayer(d, P);
        loud = loudest(L);
        enableControls(fig);
        fig.addEventListener("click", onClick);
        plot.addEventListener("pointerdown", onDown);
        plot.addEventListener("pointermove", onMove);
        plot.addEventListener("pointerup", onUp);
        plot.addEventListener("pointercancel", onUp);
        plot.addEventListener("keydown", onKey);
        fig.classList.add("pl-live");
        draw();
      })
      .catch((err) => {
        part("readout").textContent = `The figure's data didn't load (${err.message}); the picture above is the default setting.`;
      });
  });

  return () => {
    alive = false;
    stopWatching();
    frame.cancel();
    fig.removeEventListener("click", onClick);
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("keydown", onKey);
  };
}
