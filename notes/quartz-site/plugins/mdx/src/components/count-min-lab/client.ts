// Browser side of the Count-Min figure: picking a page on the scatter splits
// its counters; changing the sketch's rows or width reruns it on every page.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { analyze, cells, PAGES, sampleIndices, VIEWS, type Stats } from "./model";
import { chart, counts, keyOrder, pickMark, pickText, positions, readout, rows, sizeText } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.cml");
  if (!figure) return () => {};
  const { part, output } = lookup(figure);
  const plot = part("chart");
  const dSel = figure.querySelector<HTMLSelectElement>('select[name="d"]')!;
  const wSel = figure.querySelector<HTMLSelectElement>('select[name="logw"]')!;
  const seed = Number(figure.dataset.seed) || 1;
  const idx = sampleIndices(PAGES);
  let pick = Number(figure.dataset.pick) || 0;
  let stats: Stats | null = null;
  let pos: { x: number; y: number }[] = [];
  /** Sample positions ordered by true views, then estimate, for the arrow keys. */
  let order: number[] = [];
  let builtFor = "";

  const draw = () => {
    const logW = Number(wSel.value);
    const d = Number(dSel.value);
    const key = `${logW}:${d}`;
    if (key !== builtFor) {
      stats = analyze(counts(), logW, d, seed, idx);
      pos = positions(stats.sample);
      order = keyOrder(stats.sample);
      plot.innerHTML = chart(stats, pick);
      part("readout").innerHTML = readout(stats);
      output("kb").value = `(${sizeText(logW, d)})`;
      builtFor = key;
    } else {
      part("pick").innerHTML = pickMark(pos[pick]);
    }
    const cs = cells(counts(), logW, d, seed, idx[pick]);
    part("rows").innerHTML = rows(cs, VIEWS, 2 ** logW);
    part("pick-text").innerHTML = pickText(idx[pick], cs, VIEWS, 2 ** logW);
    const p = stats!.sample[pick];
    plot.setAttribute("aria-valuenow", String(order.indexOf(pick)));
    plot.setAttribute("aria-valuetext", `page ranked ${idx[pick] + 1}, ${p.a} views, estimate ${p.est}`);
  };
  const { schedule, cancel } = frameScheduler(draw);

  const choose = (k: number) => {
    if (k !== pick) {
      pick = k;
      schedule();
    }
  };

  const onClick = (event: MouseEvent) => {
    const svg = plot.querySelector("svg");
    const pt = svg && svgPoint(svg, event);
    if (!pt || !pos.length) return;
    let best = 0;
    let bd = Infinity;
    for (let k = 0; k < pos.length; k++) {
      const dd = (pos[k].x - pt.x) ** 2 + (pos[k].y - pt.y) ** 2;
      if (dd < bd) {
        bd = dd;
        best = k;
      }
    }
    choose(best);
  };

  const onKey = (event: KeyboardEvent) => {
    const at = order.indexOf(pick);
    const big = Math.max(1, Math.round(order.length / 20));
    const to: Record<string, number> = {
      ArrowRight: at + 1,
      ArrowUp: at + 1,
      ArrowLeft: at - 1,
      ArrowDown: at - 1,
      PageUp: at + big,
      PageDown: at - big,
      Home: 0,
      End: order.length - 1,
    };
    if (!(event.key in to)) return;
    event.preventDefault();
    choose(order[Math.max(0, Math.min(order.length - 1, to[event.key]))]);
  };

  const onChange = () => schedule();

  plot.addEventListener("click", onClick);
  plot.addEventListener("keydown", onKey);
  dSel.addEventListener("change", onChange);
  wSel.addEventListener("change", onChange);
  plot.tabIndex = 0;
  enableControls(figure);
  draw();

  return () => {
    plot.removeEventListener("click", onClick);
    plot.removeEventListener("keydown", onKey);
    dSel.removeEventListener("change", onChange);
    wSel.removeEventListener("change", onChange);
    cancel();
  };
}
