// Markup for the NocMesh figure: a 4 x 4 mesh whose links and ejection
// channels are shaded by the utilisation a simulation measured, and the mean
// latency against offered load for 1, 2 and 4 virtual channels. The build
// runs the simulations for the default state, so the page shows real results
// before the script loads; the client redraws the same parts with the same
// functions.

import { esc } from "../../shared/format";
import { bounds, DEFAULTS, EAST, injects, SOUTH, PATTERNS, simulate, withVcs, xyOf, type Bound, type Config, type Pattern, type Result } from "./model";

export const VC_OPTIONS = [1, 2, 4];
export const K = 4;
/** Offered loads on the latency curve, flits per injecting node per cycle. */
export const CURVE_RATES = [0.02, ...Array.from({ length: 20 }, (_, i) => Math.round((i + 1) * 5) / 100)];
/** The curve's y axis ends here; points above it are drawn on the top edge. */
export const YMAX = 60;

export interface State {
  pattern: Pattern;
  vcs: number;
  rate: number;
}

export interface CurvePoint {
  rate: number;
  latency: number;
  accepted: number;
}
export type Curves = Record<string, CurvePoint[]>;

const PATTERN_LABEL: Record<Pattern, string> = { uniform: "uniform random", transpose: "transpose", hotspot: "hotspot" };
const vcLabel = (v: number) => `${v} VC${v > 1 ? "s" : ""} × ${8 / v} flits`;

export const config = (s: State, rate = s.rate): Config => withVcs({ ...DEFAULTS, pattern: s.pattern, rate }, s.vcs);
export const detailRun = (s: State): Result => simulate(config(s));
export const boundsOf = (p: Pattern): Bound => bounds(K, p, DEFAULTS.h, DEFAULTS.len);

/** One latency curve: short runs, stopped once two points in a row are off the chart. */
export function curveFor(pattern: Pattern, vcs: number, rates = CURVE_RATES): CurvePoint[] {
  const pts: CurvePoint[] = [];
  let off = 0;
  for (const rate of rates) {
    const r = simulate(withVcs({ ...DEFAULTS, pattern, rate, warmup: 500, measure: 3000 }, vcs));
    pts.push({ rate, latency: r.latency, accepted: r.accepted });
    off = r.latency > YMAX ? off + 1 : 0;
    if (off >= 2) break;
  }
  return pts;
}

const f1 = (v: number) => v.toFixed(1);
const f2 = (v: number) => v.toFixed(2);
const node = (n: number) => {
  const [x, y] = xyOf(K, n);
  return `(${x},${y})`;
};
const DIRS = ["east", "west", "south", "north"];
const DX = [1, -1, 0, 0];
const DY = [0, 0, 1, -1];
const linkName = (i: number) => {
  const n = Math.floor(i / 4);
  const [x, y] = xyOf(K, n);
  const p = i % 4;
  return `${node(n)}→(${x + DX[p]},${y + DY[p]})`;
};

/** Utilisation bins and the fill opacity of each, shared by the mesh and its legend. */
export const BINS = [0.2, 0.4, 0.6, 0.8, Infinity];
export const OPACITY = [0.1, 0.3, 0.5, 0.72, 0.95];
const bin = (u: number) => BINS.findIndex((b) => u < b);

// ---- mesh ----------------------------------------------------------------------------

const PITCH = 54;
const ORIGIN = 44;
const SIDE = 24;
const MW = ORIGIN * 2 + PITCH * (K - 1);
const cx = (x: number) => ORIGIN + PITCH * x;

function arrow(x1: number, y1: number, x2: number, y2: number): string {
  // A filled arrow from (x1, y1) to (x2, y2): shaft 3.5 wide, head 8 wide and 6 long.
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const hb = len - 6;
  const pt = (a: number, b: number) => `${f1(x1 + ux * a + px * b)} ${f1(y1 + uy * a + py * b)}`;
  return `M${pt(0, -1.75)}L${pt(hb, -1.75)}L${pt(hb, -4)}L${pt(len, 0)}L${pt(hb, 4)}L${pt(hb, 1.75)}L${pt(0, 1.75)}Z`;
}

export function meshSvg(s: State, run: Result): string {
  const parts: string[] = [];
  for (let i = 0; i < K; i++) {
    parts.push(`<text class="noc-tick" x="${cx(i)}" y="16" text-anchor="middle">x=${i}</text>`);
    parts.push(`<text class="noc-tick" x="2" y="${cx(i) + 4}">y=${i}</text>`);
  }
  for (let n = 0; n < K * K; n++) {
    const [x, y] = xyOf(K, n);
    for (let p = 0; p < 4; p++) {
      const nx = x + DX[p];
      const ny = y + DY[p];
      if (nx < 0 || ny < 0 || nx >= K || ny >= K) continue;
      // Offset each direction to its own side of the centre line.
      const off = p === EAST || p === SOUTH ? -5 : 5;
      const ox = DY[p] !== 0 ? off : 0;
      const oy = DX[p] !== 0 ? off : 0;
      const gap = SIDE / 2 + 3;
      const x1 = cx(x) + DX[p] * gap + ox;
      const y1 = cx(y) + DY[p] * gap + oy;
      const x2 = cx(nx) - DX[p] * gap + ox;
      const y2 = cx(ny) - DY[p] * gap + oy;
      const u = run.link[n * 4 + p];
      parts.push(`<path class="noc-link" d="${arrow(x1, y1, x2, y2)}" fill-opacity="${OPACITY[bin(u)]}"><title>${linkName(n * 4 + p)} ${DIRS[p]}: ${f2(u)} flits/cycle</title></path>`);
    }
  }
  for (let n = 0; n < K * K; n++) {
    const [x, y] = xyOf(K, n);
    const u = run.eject[n];
    const cls = ["noc-node", injects(K, s.pattern, n) ? "" : "noc-quiet", s.pattern === "hotspot" && n === 0 ? "noc-hot" : ""].filter(Boolean).join(" ");
    parts.push(`<rect class="${cls}" x="${cx(x) - SIDE / 2}" y="${cx(y) - SIDE / 2}" width="${SIDE}" height="${SIDE}" rx="3"><title>node ${node(n)}: ejects ${f2(u)} flits/cycle</title></rect>`);
    parts.push(`<rect class="noc-eject" x="${cx(x) - SIDE / 2 + 2}" y="${cx(y) - SIDE / 2 + 2}" width="${SIDE - 4}" height="${SIDE - 4}" rx="2" fill-opacity="${OPACITY[bin(u)]}" pointer-events="none"/>`);
  }
  const busiest = busiestLink(run);
  const label = `Link utilisation in a simulated 4 by 4 mesh, ${PATTERN_LABEL[s.pattern]} traffic at ${f2(s.rate)} flits per node per cycle, ${vcLabel(s.vcs)}. Busiest link ${linkName(busiest)} carries ${f2(run.link[busiest])} flits per cycle.`;
  return `<svg class="noc-mesh-svg" viewBox="0 0 ${MW} ${MW}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

export const busiestLink = (run: Result): number => {
  let best = 0;
  run.link.forEach((u, i) => {
    if (u > run.link[best]) best = i;
  });
  return best;
};

// ---- latency against offered load -----------------------------------------------------

const W = 400;
const H = 250;
const M = { left: 44, right: 12, top: 14, bottom: 40 };
const pw = W - M.left - M.right;
const ph = H - M.top - M.bottom;
const X = (v: number) => M.left + v * pw;
const Y = (v: number) => M.top + (1 - Math.min(v, YMAX) / YMAX) * ph;
export const SERIES_CLASS: Record<number, string> = { 1: "noc-s1", 2: "noc-s2", 4: "noc-s4" };

export function curveSvg(s: State, curves: Curves, run?: Result): string {
  const b = boundsOf(s.pattern);
  const parts: string[] = [];
  for (let v = 0; v <= YMAX; v += 20) {
    parts.push(`<line class="noc-grid" x1="${M.left}" x2="${W - M.right}" y1="${f1(Y(v))}" y2="${f1(Y(v))}"/>`);
    parts.push(`<text class="noc-tick" x="${M.left - 6}" y="${f1(Y(v) + 4)}" text-anchor="end">${v}</text>`);
  }
  for (let v = 0; v <= 1.0001; v += 0.25) parts.push(`<text class="noc-tick" x="${f1(X(v))}" y="${H - M.bottom + 15}" text-anchor="middle">${v === 0 ? "0" : v.toFixed(2)}</text>`);
  parts.push(
    `<text class="noc-tick" x="${M.left + pw / 2}" y="${H - 4}" text-anchor="middle">offered load (flits/node/cycle)</text>`,
    `<text class="noc-tick" transform="translate(11 ${M.top + ph / 2}) rotate(-90)" text-anchor="middle">mean latency (cycles)</text>`,
    `<line class="noc-axis" x1="${M.left}" x2="${M.left}" y1="${M.top}" y2="${H - M.bottom}"/>`,
    `<line class="noc-axis" x1="${M.left}" x2="${W - M.right}" y1="${H - M.bottom}" y2="${H - M.bottom}"/>`,
    `<line class="noc-t0" x1="${M.left}" x2="${W - M.right}" y1="${f1(Y(b.t0))}" y2="${f1(Y(b.t0))}"/>`,
    `<line class="noc-bound" x1="${f1(X(b.bound))}" x2="${f1(X(b.bound))}" y1="${M.top}" y2="${H - M.bottom}"/>`,
    `<line class="noc-now" x1="${f1(X(s.rate))}" x2="${f1(X(s.rate))}" y1="${M.top}" y2="${H - M.bottom}"/>`,
  );
  // Draw the chosen configuration last, so it sits on top.
  const order = [...VC_OPTIONS.filter((v) => v !== s.vcs), s.vcs];
  for (const v of order) {
    const pts = curves[String(v)] ?? [];
    if (pts.length < 2) continue;
    const d = pts.map((p) => `${f1(X(p.rate))} ${f1(Y(p.latency))}`).join("L");
    parts.push(`<path class="noc-curve ${SERIES_CLASS[v]}${v === s.vcs ? " noc-chosen" : ""}" d="M${d}"><title>${esc(vcLabel(v))}</title></path>`);
  }
  // Labels go on top of the curves, on a halo. The bound label sits at 18 cycles, on the side of
  // the dashed line where every curve is either still low or already pinned to the top edge; with
  // the bound near the right edge both labels move to its left so the line does not cross them.
  const left = b.bound > 0.8;
  const side = left ? -4 : 4;
  const anchor = left ? "end" : "start";
  parts.push(
    `<text class="noc-tick noc-halo" x="${f1(left ? X(b.bound) - 4 : W - M.right - 2)}" y="${f1(Y(b.t0) + 13)}" text-anchor="end">zero-load ${f1(b.t0)}</text>`,
    `<text class="noc-tick noc-halo noc-bound-label" x="${f1(X(b.bound) + side)}" y="${f1(Y(18) + 4)}" text-anchor="${anchor}">bound ${f2(b.bound)}</text>`,
  );
  if (run) parts.push(`<circle class="noc-dot ${SERIES_CLASS[s.vcs]}" cx="${f1(X(s.rate))}" cy="${f1(Y(run.latency))}" r="4.5"/>`);
  const label = `Mean latency against offered load for ${PATTERN_LABEL[s.pattern]} traffic in the simulated mesh, for 1, 2 and 4 virtual channels; zero-load latency ${f1(b.t0)} cycles; channel-load bound ${f2(b.bound)} flits per node per cycle.`;
  return `<svg class="noc-curve-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

// ---- readout ------------------------------------------------------------------------------

function boundText(p: Pattern, b: Bound): string {
  const [kind, idx] = b.bottleneck.split(" ");
  const where = kind === "link" ? `link ${linkName(Number(idx))}` : kind === "eject" ? `the ejection channel of node ${node(Number(idx))}` : "the injection channel";
  const why = p === "uniform" ? ", one of the links that cross the middle of the mesh" : p === "transpose" ? ", which carries three of the twelve flows" : ", which receives 20% of every other node's packets";
  return `The channel-load bound, ${f2(b.bound)}, is set by ${where}${why}.`;
}

export function readout(s: State, run: Result): string {
  const b = boundsOf(s.pattern);
  const busiest = busiestLink(run);
  const lat = run.latency > YMAX ? `<strong>${Math.round(run.latency)}</strong> cycles and growing with the length of the run` : `<strong>${f1(run.latency)}</strong> cycles`;
  // A run's generated load is a sample and can land a little above the slider's 1.00.
  const gen = run.offered > 1 ? "≈1.00" : f2(run.offered);
  return `Generated ${gen}, delivered <strong>${f2(run.accepted)}</strong> flits/node/cycle; the worst node delivered ${Math.round(Math.min(run.worst, 1) * 100)}% of the flits it generated. Mean latency ${lat} (zero-load ${f1(b.t0)}). Busiest link ${linkName(busiest)}: ${f2(run.link[busiest])} flits/cycle. ${boundText(s.pattern, b)}`;
}

// ---- whole figure -------------------------------------------------------------------------

export interface Props {
  pattern?: string;
  vcs?: number;
  rate?: number;
}

export function stateFrom(props: Props): State {
  const pattern = (PATTERNS as string[]).includes(String(props.pattern)) ? (props.pattern as Pattern) : "uniform";
  const vcs = VC_OPTIONS.includes(Number(props.vcs)) ? Number(props.vcs) : 2;
  const r = Number(props.rate);
  const rate = Number.isFinite(r) && r >= 0.02 && r <= 1 ? Math.round(r * 50) / 50 : 0.5;
  return { pattern, vcs, rate };
}

export const allCurves = (p: Pattern): Curves => Object.fromEntries(VC_OPTIONS.map((v) => [String(v), curveFor(p, v)]));

export function render(props: Props): string {
  const s = stateFrom(props);
  const run = detailRun(s);
  const curves = allCurves(s.pattern);
  const patternButtons = PATTERNS.map((p) => `<button type="button" name="pattern-${p}" data-pattern="${p}" aria-pressed="${p === s.pattern}" disabled>${esc(PATTERN_LABEL[p])}</button>`).join("");
  const vcButtons = VC_OPTIONS.map((v) => `<button type="button" name="vcs-${v}" data-vcs="${v}" aria-pressed="${v === s.vcs}" disabled><span class="noc-sw ${SERIES_CLASS[v]}"></span><span>${esc(vcLabel(v))}</span></button>`).join("");
  const legend = BINS.map((_, i) => `<span class="noc-key"><span class="noc-swatch"><span style="opacity:${OPACITY[i]}"></span></span><span>${i === 0 ? "&lt; 0.2" : i === BINS.length - 1 ? "≥ 0.8" : `${(i * 0.2).toFixed(1)}–${((i + 1) * 0.2).toFixed(1)}`}</span></span>`).join("");
  return [
    `<figure class="noc" data-state="${esc(JSON.stringify(s))}" data-curves="${esc(JSON.stringify(curves))}">`,
    `<div class="noc-controls">`,
    `<div class="noc-row"><span class="noc-label">Traffic</span><div class="noc-buttons" data-part="patterns">${patternButtons}</div></div>`,
    `<div class="noc-row"><span class="noc-label">Buffers per input port</span><div class="noc-buttons" data-part="vcs">${vcButtons}</div></div>`,
    `<label class="noc-slider"><span>Offered load, flits per node per cycle <output name="rate-out">${f2(s.rate)}</output></span><input type="range" name="rate" min="0.02" max="1" step="0.02" value="${s.rate}" aria-valuetext="${f2(s.rate)} flits per node per cycle" disabled></label>`,
    `</div>`,
    `<div class="noc-panels">`,
    `<div class="noc-panel noc-mesh" data-part="mesh">${meshSvg(s, run)}</div>`,
    `<div class="noc-panel noc-plot" data-part="curve">${curveSvg(s, curves, run)}</div>`,
    `</div>`,
    `<div class="noc-legend" aria-hidden="true"><span class="noc-legend-title">Flits per cycle on a link (arrow) or ejected at a node (square):</span>${legend}</div>`,
    `<p class="noc-readout" data-part="readout" aria-live="polite">${readout(s, run)}</p>`,
    `<figcaption>A simulation, run in the page: a 4×4 mesh of input-queued routers with XY routing, wormhole flow control with credits, 4-flit packets and one cycle per hop, with 8 flits of buffer per input port split into 1, 2 or 4 virtual channels. The mesh shows one run of 1,000 warm-up and 4,000 measured cycles at the chosen load. Each curve point is one run of 500 and 3,000 cycles; points above 60 cycles sit on the top edge, and a curve stops after two of them. Under transpose the four diagonal nodes (dashed) send nothing; under hotspot the corner node (thick outline) receives 20% of every other node's packets.</figcaption>`,
    `</figure>`,
  ].join("");
}
