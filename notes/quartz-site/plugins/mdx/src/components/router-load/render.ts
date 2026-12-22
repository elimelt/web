// Build-time markup for the router load figure: the drop-rate grids for every
// text, computed here from the recorded routing of the 8-expert model's last
// switch layer (encoder block 12), and the strip of sampled batches for the
// default cell. The grids for all five texts go into data-grids, so a change
// of text redraws them without recomputing; the browser fetches the routing
// only to draw the strip for another cell.

import { esc } from "../../shared/format";
import data from "../../../../../../content/ml/serving-systems/mixture-of-experts/router-e8-layer11.json";
import { DEFAULT_CELL, LEGEND, TRAFFIC, grids, readout, stripHtml, trafficSelect } from "./draw";
import { BATCHES, CFS, STRIP, grids as computeGrids, loadRoutes, strip, type Grid, type Mode, type RouterData, type Traffic } from "./model";

export interface Props {
  base?: string;
}

/** Every text's grids, rounded to 6 decimals for the attribute. */
export function allGrids(): Record<Traffic, Record<Mode, Grid>> {
  const r = loadRoutes(data as RouterData);
  const out = {} as Record<Traffic, Record<Mode, Grid>>;
  for (const [t] of TRAFFIC) {
    const g = computeGrids(r, t);
    const round = (x: Grid) => x.map((row) => row.map((v) => Math.round(v * 1e6) / 1e6));
    out[t] = { tokens: round(g.tokens), sequences: round(g.sequences) };
  }
  return out;
}

let cache: Record<Traffic, Record<Mode, Grid>> | null = null;

export function render(props: Props = {}): string {
  const r = loadRoutes(data as RouterData);
  cache ??= allGrids();
  const t: Traffic = "mixed";
  const sel = { ...DEFAULT_CELL };
  const g = cache[t];
  const batches = strip(r, t, BATCHES[sel.b], sel.mode);
  return [
    `<figure class="rlod" data-base="${esc(props.base ?? "")}" data-grids="${esc(JSON.stringify(cache))}">`,
    `<p class="rl-head"><label>Share of tokens dropped from batches of ${trafficSelect(t)}</label> by the ${r.N}-expert Switch-Base, switch layer in encoder block ${r.layer + 1}</p>`,
    `<div class="rl-grids" data-part="grids">${grids(g, sel, false)}</div>`,
    `<p class="rl-readout" data-part="readout" aria-live="polite">${readout(r.N, sel, g, batches)}</p>`,
    `<div data-part="strip">${stripHtml(batches, BATCHES[sel.b], CFS[sel.c])}</div>`,
    LEGEND,
    `<figcaption>Expert choices recorded from Google's released Switch-Base checkpoint with 8 experts (top-1 routing) on 8,192 tokens each of Go blog prose, Go source code, Shakespeare and math-heavy Markdown. Each expert holds ⌈cB/N⌉ tokens of a batch, and tokens past that are the ones a fixed-capacity layer drops. Independent-token cells are exact expectations; whole-sequence cells average 2,000 sampled batches. Selecting a cell draws ${STRIP} batches at that setting from the recorded choices, in your browser.</figcaption>`,
    `</figure>`,
  ].join("");
}
