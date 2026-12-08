// Markup for the flame graph. Boxes are absolutely positioned HTML elements
// whose left and width are percentages, so labels keep their size and are cut
// with an ellipsis at any width instead of shrinking with a scaled SVG. The
// build renders the default view; the client redraws the same parts.

import { esc } from "../../shared/format";
import {
  acrossRuns,
  buildTree,
  DATA,
  deeperShare,
  hue,
  layout,
  matcher,
  profile,
  RATES,
  RUNS,
  searchShare,
  share,
  standardError,
  type Box,
  type Profile,
  type Rate,
  type Tree,
} from "./model";

export interface Props {
  rate?: string | number;
  run?: string | number;
  layout?: string;
  search?: string;
}

export interface State {
  tree: Tree;
  rate: Rate;
  /** 0-based run index */
  run: number;
  icicle: boolean;
  query: string;
  /** the selected call path (a node id), kept across rate and run changes */
  selected: number;
  /** the node under the pointer, if any */
  hover: number;
  p: Profile;
}

/** Rows drawn; the few deeper stacks (import machinery) are reached by zooming. */
export const ROWS = 24;
export const ROW_PX = 17;
const MIN_FRAC = 0.001;
const LABEL_FRAC = 0.03;

const asRate = (r: unknown): Rate => (RATES as readonly string[]).includes(String(r)) ? (String(r) as Rate) : "1000";

export function initialState(props: Props = {}, tree: Tree = buildTree()): State {
  const rate = asRate(props.rate);
  const run = Math.min(RUNS - 1, Math.max(0, (Number(props.run) || 1) - 1));
  return {
    tree,
    rate,
    run,
    icicle: props.layout === "icicle",
    query: props.search ?? "",
    selected: 0,
    hover: -1,
    p: profile(tree, rate, run),
  };
}

export function setProfile(state: State, rate: Rate, run: number): void {
  state.rate = rate;
  state.run = run;
  state.p = profile(state.tree, rate, run);
}

/** The zoomed node: the selection if this profile sampled it, otherwise the root. */
export const zoomOf = (state: State): number => (state.p.total[state.selected] > 0 ? state.selected : 0);

const int = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (f: number, digits = 1) => `${(f * 100).toFixed(digits)}%`;
const name = (state: State, node: number) => (node > 0 ? DATA.frames[state.tree.frame[node]][0] : "all samples");
const loc = (state: State, node: number) => (node > 0 ? DATA.frames[state.tree.frame[node]][1] : "");

/** The window of rows drawn: keep up to three ancestors of a deep zoom in view. */
export function windowOf(state: State, boxes: Box[]): { offset: number; boxes: Box[] } {
  const zoom = zoomOf(state);
  const zoomRow = zoom > 0 ? state.tree.depth[zoom] - 1 : 0;
  const offset = Math.max(0, zoomRow - 3);
  return {
    offset,
    boxes: boxes.filter((b) => b.row >= offset && b.row < offset + ROWS).map((b) => ({ ...b, row: b.row - offset })),
  };
}

export function chart(state: State): string {
  const zoom = zoomOf(state);
  const { boxes } = windowOf(state, layout(state.tree, state.p, zoom, MIN_FRAC, Infinity));
  const match = matcher(DATA, state.query);
  const out: string[] = [];
  for (const b of boxes) {
    const n = name(state, b.node);
    const w = b.x1 - b.x0;
    const cls = ["fg-box"];
    if (b.ancestor) cls.push("fg-anc");
    if (match(state.tree.frame[b.node])) cls.push("fg-hit");
    if (b.node === zoom && zoom > 0) cls.push("fg-zoom");
    const pos = state.icicle ? "top" : "bottom";
    const style = `left:${(b.x0 * 100).toFixed(3)}%;width:${(w * 100).toFixed(3)}%;${pos}:${b.row * ROW_PX}px;--fg-h:${hue(n) % 56}`;
    const label = w >= LABEL_FRAC ? esc(n) : "";
    // labelled boxes are keyboard targets too; the narrow ones are reached by zooming
    const focus = label ? ` tabindex="0" role="button"` : "";
    out.push(`<div class="${cls.join(" ")}" data-node="${b.node}"${focus} style="${style}">${label}</div>`);
  }
  return out.join("");
}

export function chartLabel(state: State): string {
  const p = state.p;
  const zoom = zoomOf(state);
  // the functions with the most self time (the widest top edges), summed over call paths
  const bySelf = new Map<string, number>();
  p.self.forEach((v, i) => {
    if (i > 0 && v > 0) bySelf.set(name(state, i), (bySelf.get(name(state, i)) ?? 0) + v);
  });
  const list = [...bySelf]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([n, v]) => `${n} ${pct(v / p.samples)}`)
    .join(", ");
  const z = zoom > 0 ? ` Zoomed to ${name(state, zoom)}.` : "";
  return `${state.icicle ? "Icicle" : "Flame"} graph of ${int(p.samples)} samples at ${state.rate} Hz, run ${state.run + 1}.${z} Largest self time: ${list}.`;
}

// The status lines below the search row. Each is kept short enough to fit one
// line of a 380px-wide figure, and the figure reserves all three, so the chart
// does not move as they change.
export function summary(state: State): string {
  const zoom = zoomOf(state);
  const deep = deeperShare(state.tree, state.p, zoom, windowOf(state, []).offset + ROWS);
  const deeper = deep > 0 ? `; ${pct(deep)} go deeper than shown` : "";
  return `${int(state.p.samples)} samples${deeper}.`;
}

export function zoomText(state: State): string {
  const zoom = zoomOf(state);
  if (zoom === 0) return "Not zoomed.";
  const { offset } = windowOf(state, []);
  const outer = offset > 0 ? `; ${offset} outer frame${offset === 1 ? "" : "s"} hidden` : "";
  return `Zoomed to ${pct(state.p.total[zoom] / state.p.samples)}${outer}.`;
}

const range = (xs: number[]) => {
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  return lo === hi ? pct(lo) : `${pct(lo)} to ${pct(hi)}`;
};

export function detail(state: State): string {
  const node = state.hover >= 0 ? state.hover : state.selected;
  if (node <= 0) {
    return `<span class="fg-d1">Click or tap a frame to zoom to it and read its share of the samples; hovering shows the numbers without zooming. Colours carry no meaning.</span>`;
  }
  const s = share(state.p, node);
  const n = state.p.samples;
  const runs = acrossRuns(state.tree, state.rate, node);
  const head = `<span class="fg-d1"><b>${esc(name(state, node))}</b> <span class="fg-loc">${esc(loc(state, node))}</span></span>`;
  const here =
    s.inclusive > 0
      ? `This call path: ${int(state.p.total[node])} of ${int(n)} samples, ${pct(s.inclusive)} inclusive and ${pct(s.self)} self; standard error ±${(standardError(s.inclusive, n) * 100).toFixed(1)} points.`
      : `This call path has no samples in run ${state.run + 1} at ${state.rate} Hz.`;
  const across = `Inclusive share in the ${RUNS} runs at ${state.rate} Hz: ${range(runs)}.`;
  return `${head}<span class="fg-d2">${esc(here)}</span><span class="fg-d3">${esc(across)}</span>`;
}

export function matchText(state: State): string {
  if (!state.query.trim()) return "";
  const m = matcher(DATA, state.query);
  const here = searchShare(state.tree, state.p, m);
  const runs = Array.from({ length: RUNS }, (_, r) => searchShare(state.tree, profile(state.tree, state.rate, r), m));
  const lo = Math.min(...runs);
  const hi = Math.max(...runs);
  const spread = lo === hi ? pct(lo) : `${(lo * 100).toFixed(1)}\u2013${pct(hi)}`;
  return `Matches ${pct(here)} of samples; runs ${spread}`;
}

const btn = (nm: string, label: string, pressed: boolean, aria?: string) =>
  `<button type="button" name="${nm}" aria-pressed="${pressed}"${aria ? ` aria-label="${aria}"` : ""} disabled>${label}</button>`;

export function render(props: Props = {}): string {
  const state = initialState(props);
  const rates = RATES.map((r) => btn(`rate-${r}`, `${r} Hz`, r === state.rate)).join("");
  const runs = Array.from({ length: RUNS }, (_, i) => btn(`run-${i}`, String(i + 1), i === state.run, `Run ${i + 1}`)).join("");
  return `<figure class="fg" data-rate="${state.rate}" data-run="${state.run + 1}" data-layout="${state.icicle ? "icicle" : "flame"}" data-search="${esc(state.query)}">
<div class="fg-controls">
<div class="fg-group" role="group" aria-label="Sampling rate"><span class="fg-glabel">Rate</span>${rates}</div>
<div class="fg-group" role="group" aria-label="Run"><span class="fg-glabel">Run</span>${runs}</div>
<div class="fg-group" role="group" aria-label="Layout">${btn("flame", "Flame", !state.icicle)}${btn("icicle", "Icicle", state.icicle)}</div>
</div>
<div class="fg-search"><input type="search" name="q" value="${esc(state.query)}" placeholder="Search frames" aria-label="Search frame names" autocomplete="off" spellcheck="false" disabled><button type="button" name="reset" disabled>Reset zoom</button></div>
<div class="fg-status"><output name="summary">${esc(summary(state))}</output><output name="zoom">${esc(zoomText(state))}</output><output name="match">${esc(matchText(state))}</output></div>
<div class="fg-chart${state.icicle ? " fg-icicle" : ""}" data-part="chart" role="img" aria-label="${esc(chartLabel(state))}" style="height:${ROWS * ROW_PX}px">${chart(state)}</div>
<p class="fg-detail" data-part="detail" aria-live="polite">${detail(state)}</p>
<figcaption>Profiles recorded with py-spy 0.4.4 while Python-Markdown rendered this site's 203 Markdown files eight times (CPython 3.13, 6 to 7 s each). Each rate has five independent recordings. Width is the share of samples whose stack contains the frame; frames narrower than 0.1% of the view are not drawn.</figcaption>
</figure>`;
}
