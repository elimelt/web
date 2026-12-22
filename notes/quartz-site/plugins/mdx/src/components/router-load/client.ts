// Browser side of the router load figure. The build drew both grids for every
// text (in data-grids) and the strip for the default cell. When the figure
// scrolls into view this fetches the recorded routing (about 44 KB) and
// enables the text select and the grid cells; selecting a cell samples its
// strip of batches from the routing.

import { frameScheduler, lookup, whenVisible } from "../../shared/dom";
import { DEFAULT_CELL, grids, readout, stripHtml, type Cell } from "./draw";
import { BATCHES, CFS, MODES, loadRoutes, strip, type Grid, type Mode, type RouterData, type Routes, type Traffic } from "./model";

export function mount(root: HTMLElement): () => void {
  const fig = root.querySelector<HTMLElement>("figure.rlod");
  if (!fig) return () => {};
  const { part } = lookup(fig);
  const select = fig.querySelector<HTMLSelectElement>('select[name="traffic"]')!;
  const all = JSON.parse(fig.dataset.grids ?? "{}") as Record<Traffic, Record<Mode, Grid>>;
  let traffic: Traffic = "mixed";
  let sel: Cell = { ...DEFAULT_CELL };
  let routes: Routes | null = null;
  let alive = true;
  let focusCell = false;

  const draw = () => {
    if (!routes) return;
    const g = all[traffic];
    const grid = part("grids");
    const refocus = focusCell || (document.activeElement instanceof HTMLElement && grid.contains(document.activeElement));
    focusCell = false;
    grid.innerHTML = grids(g, sel, true);
    if (refocus) grid.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
    const batches = strip(routes, traffic, BATCHES[sel.b], sel.mode);
    part("readout").innerHTML = readout(routes.N, sel, g, batches);
    part("strip").innerHTML = stripHtml(batches, BATCHES[sel.b], CFS[sel.c]);
  };
  const frame = frameScheduler(draw);

  const cellOf = (b: HTMLElement): Cell => ({ mode: b.dataset.mode as Mode, b: Number(b.dataset.b), c: Number(b.dataset.c) });

  const onClick = (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button.rl-cell");
    if (!b || !fig.contains(b)) return;
    sel = cellOf(b);
    focusCell = true;
    frame.schedule();
  };
  // The two grids read as one grid ten columns wide: left and right cross from one to the other.
  const onKey = (e: KeyboardEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button.rl-cell");
    if (!b) return;
    const at = cellOf(b);
    let col = MODES.indexOf(at.mode) * BATCHES.length + at.b;
    let row = at.c;
    const cols = MODES.length * BATCHES.length;
    if (e.key === "ArrowRight") col = Math.min(cols - 1, col + 1);
    else if (e.key === "ArrowLeft") col = Math.max(0, col - 1);
    else if (e.key === "ArrowDown") row = Math.min(CFS.length - 1, row + 1);
    else if (e.key === "ArrowUp") row = Math.max(0, row - 1);
    else if (e.key === "Home") col = 0;
    else if (e.key === "End") col = cols - 1;
    else return;
    e.preventDefault();
    sel = { mode: MODES[Math.floor(col / BATCHES.length)], b: col % BATCHES.length, c: row };
    focusCell = true;
    frame.schedule();
  };
  const onTraffic = () => {
    traffic = select.value as Traffic;
    frame.schedule();
  };

  const stopWatching = whenVisible(fig, (visible) => {
    if (!visible || routes) return;
    stopWatching();
    const url = `${fig.dataset.base ?? ""}router-e8-layer11.json`;
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        return res.json() as Promise<RouterData>;
      })
      .then((d) => {
        if (!alive) return;
        routes = loadRoutes(d);
        select.disabled = false;
        fig.addEventListener("click", onClick);
        fig.addEventListener("keydown", onKey);
        select.addEventListener("change", onTraffic);
        draw();
      })
      .catch((err) => {
        part("readout").textContent = `The figure's data didn't load (${err.message}); the grids above are complete, and the batches below are the default cell's.`;
      });
  });

  return () => {
    alive = false;
    stopWatching();
    frame.cancel();
    fig.removeEventListener("click", onClick);
    fig.removeEventListener("keydown", onKey);
    select.removeEventListener("change", onTraffic);
  };
}
