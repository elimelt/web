// Browser side of the Windows page-list figure. When the figure first comes
// into view it reruns every row's simulation, watching all of gcc's pages
// (a few hundred milliseconds, one row per task so the page stays
// responsive). The reader then picks a page on the map (click, arrow keys,
// or the buttons beside its name) and each row redraws that page's life; the
// radio on a row recolours the map by that row's faults.

import { enableControls, frameScheduler, lookup, svgPoint, whenVisible } from "../../shared/dom";
import {
  COLS,
  gridInner,
  gridValueText,
  pageClasses,
  pageLine,
  pageTitle,
  phasesFor,
  presetFor,
  rowsFor,
  trackSvg,
  type Model,
} from "./render";
import type { Result } from "./model";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.wpl");
  if (!figure) return () => {};
  const ui = lookup(figure);
  const preset = presetFor(figure.dataset.preset);
  const grid = ui.part("grid").querySelector<SVGSVGElement>("svg")!;
  const rowEls = [...figure.querySelectorAll<HTMLElement>(".wpl-row[data-row]")];
  let page = Number(figure.dataset.page) || 0;
  let colorRow = 0;
  let m: Model | null = null;
  const classes: Uint8Array[] = [];
  let timer = 0;
  let stopWatching: (() => void) | null = null;

  const draw = () => {
    if (!m) return;
    const cls = classes[colorRow];
    grid.innerHTML = gridInner(cls, page);
    grid.setAttribute("aria-valuenow", String(page));
    grid.setAttribute("aria-valuetext", gridValueText(cls, page));
    ui.output("page").value = pageTitle(page);
    m.results.forEach((res, i) => {
      const el = rowEls[i];
      const life = res.life!;
      el.querySelector("svg.wpl-track")!.outerHTML = trackSvg(life, page, m!.phases);
      el.querySelector(".wpl-pl")!.textContent = pageLine(life, page);
    });
  };
  const frame = frameScheduler(draw);
  const setPage = (p: number) => {
    const n = classes[0]?.length ?? 0;
    const next = Math.max(0, Math.min(n - 1, p));
    if (next !== page) {
      page = next;
      frame.schedule();
    }
  };

  const onGridDown = (e: PointerEvent) => {
    const pt = svgPoint(grid, e);
    if (!pt) return;
    const c = Math.floor(pt.x);
    const r = Math.floor(pt.y);
    if (c < 0 || c >= COLS || r < 0) return;
    setPage(r * COLS + c);
  };
  const onGridKey = (e: KeyboardEvent) => {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLS, ArrowDown: COLS };
    if (e.key in step) setPage(page + step[e.key]);
    else if (e.key === "Home") setPage(0);
    else if (e.key === "End") setPage(Number.MAX_SAFE_INTEGER);
    else return;
    e.preventDefault();
  };
  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "prev") setPage(page - 1);
    else if (b.name === "next") setPage(page + 1);
  };
  const onChange = (e: Event) => {
    const t = e.target as HTMLInputElement;
    if (t.name !== "color") return;
    colorRow = Number(t.value);
    frame.schedule();
  };

  const start = () => {
    const rows = rowsFor(preset);
    const results: Result[] = [];
    const next = () => {
      results.push(rows[results.length].run());
      if (results.length < rows.length) {
        timer = window.setTimeout(next, 0);
        return;
      }
      m = { preset, rows, results, phases: phasesFor(preset) };
      for (const res of results) classes.push(pageClasses(res.life!));
      const checked = figure.querySelector<HTMLInputElement>('input[name="color"]:checked');
      colorRow = checked ? Number(checked.value) : 0;
      grid.setAttribute("tabindex", "0");
      grid.addEventListener("pointerdown", onGridDown);
      grid.addEventListener("keydown", onGridKey);
      figure.addEventListener("click", onClick);
      figure.addEventListener("change", onChange);
      enableControls(figure);
      draw();
    };
    timer = window.setTimeout(next, 0);
  };
  stopWatching = whenVisible(figure, (visible) => {
    if (!visible || m || timer) return;
    stopWatching?.();
    stopWatching = null;
    start();
  });

  return () => {
    stopWatching?.();
    window.clearTimeout(timer);
    frame.cancel();
    grid.removeEventListener("pointerdown", onGridDown);
    grid.removeEventListener("keydown", onGridKey);
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("change", onChange);
  };
}
