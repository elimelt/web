// Markup for the D flip-flop sampler: clock, D and Q on one time axis, the
// setup and hold window shaded around every rising edge, and each edge's
// slack listed below. The reader draws D by clicking or dragging across its
// cells. The build renders the opening waveform with every control disabled.

import { esc, num } from "../../shared/format";
import { evaluate, FIGURE, parseD, PERIOD, type Config, type Q, type Result } from "./model";

export interface Props {
  d?: unknown;
}

export const CW = 12;
export const LEFT = 34;

/** Vertical metrics: the page layout, and a taller one for a phone, where the same width is scaled down by half. */
export interface Layout {
  name: "wide" | "narrow";
  ax: number;
  rowH: number;
  dH: number;
  gap: number;
}
export const LAYOUTS: Layout[] = [
  { name: "wide", ax: 18, rowH: 26, dH: 34, gap: 14 },
  { name: "narrow", ax: 26, rowH: 44, dH: 76, gap: 18 },
];

const metrics = (L: Layout) => {
  const CLK_Y = L.ax + 8;
  const D_Y = CLK_Y + L.rowH + L.gap;
  const Q_Y = D_Y + L.dH + L.gap;
  return { AX: L.ax, ROW_H: L.rowH, D_H: L.dH, CLK_Y, D_Y, Q_Y, HEIGHT: Q_Y + L.rowH + 6 };
};

const x = (b: number) => LEFT + b * CW;

function wave(levels: (0 | 1)[], y: number, h: number): string {
  let d = "";
  levels.forEach((v, i) => {
    const yy = v ? y : y + h;
    d += i === 0 ? `M${x(0)},${yy}` : `L${x(i)},${yy}`;
    d += ` L${x(i + 1)},${yy} `;
  });
  return d;
}

function clock(cfg: Config): (0 | 1)[] {
  const lv: (0 | 1)[] = [];
  for (let i = 0; i < cfg.cells; i++) lv.push(cfg.edges.some((e) => i >= e && i < e + PERIOD / 2) ? 1 : 0);
  return lv;
}

function qWave(q: Q[], y: number, h: number): string {
  const parts: string[] = [];
  let i = 0;
  while (i < q.length) {
    let j = i;
    while (j < q.length && q[j] === q[i]) j++;
    if (q[i] === "X") {
      parts.push(
        `<g class="dff-sampler-x"><rect x="${x(i)}" y="${y}" width="${(j - i) * CW}" height="${h}"/><path d="M${x(i)},${y} L${x(j)},${y} M${x(i)},${y + h} L${x(j)},${y + h}"/><text x="${(x(i) + x(j)) / 2}" y="${y + h / 2}">X</text></g>`,
      );
    } else {
      const yy = q[i] ? y : y + h;
      parts.push(`<path class="dff-sampler-wave" d="M${x(i)},${yy} L${x(j)},${yy}"/>`);
    }
    // vertical joins between runs
    if (j < q.length && q[i] !== "X" && q[j] !== "X") parts.push(`<path class="dff-sampler-wave" d="M${x(j)},${y} L${x(j)},${y + h}"/>`);
    i = j;
  }
  return parts.join("");
}

export function svgBody(d: (0 | 1)[], r: Result, cursor: number | null, L: Layout = LAYOUTS[0], cfg: Config = FIGURE): string {
  const { AX, ROW_H, D_H, CLK_Y, D_Y, Q_Y } = metrics(L);
  const out: string[] = [];
  // windows around each edge, behind everything else
  for (const e of r.edges) {
    const cls = e.ok ? "" : " dff-sampler-bad";
    out.push(`<rect class="dff-sampler-su${cls}" x="${x(e.at - cfg.setup)}" y="${D_Y - 6}" width="${cfg.setup * CW}" height="${D_H + 12}"/>`);
    out.push(`<rect class="dff-sampler-ho${cls}" x="${x(e.at)}" y="${D_Y - 6}" width="${cfg.hold * CW}" height="${D_H + 12}"/>`);
    out.push(`<line class="dff-sampler-edge" x1="${x(e.at)}" y1="${CLK_Y}" x2="${x(e.at)}" y2="${Q_Y + ROW_H}"/>`);
    out.push(`<line class="dff-sampler-tcq" x1="${x(e.at)}" y1="${Q_Y + ROW_H / 2}" x2="${x(e.at + cfg.clkToQ)}" y2="${Q_Y + ROW_H / 2}"/>`);
  }
  // axis in ns
  const every = (L.name === "wide" ? 4 : 8) / cfg.step;
  for (let b = 0; b <= cfg.cells; b += every) {
    out.push(`<text class="dff-sampler-tick" x="${x(b)}" y="${AX / 2 + 1}">${b * cfg.step}</text>`);
  }
  out.push(`<text class="dff-sampler-tick dff-sampler-unit" x="${x(cfg.cells)}" y="${AX / 2 + 1}">ns</text>`);
  out.push(`<text class="dff-sampler-lab" x="2" y="${CLK_Y + ROW_H / 2}">clk</text>`);
  out.push(`<text class="dff-sampler-lab" x="2" y="${D_Y + D_H / 2}">D</text>`);
  out.push(`<text class="dff-sampler-lab" x="2" y="${Q_Y + ROW_H / 2}">Q</text>`);
  out.push(`<path class="dff-sampler-wave dff-sampler-clk" d="${wave(clock(cfg), CLK_Y, ROW_H)}"/>`);
  // D: faint cell grid, waveform, hit cells
  for (let i = 1; i < cfg.cells; i++) out.push(`<line class="dff-sampler-grid" x1="${x(i)}" y1="${D_Y + D_H - 4}" x2="${x(i)}" y2="${D_Y + D_H}"/>`);
  out.push(`<path class="dff-sampler-wave dff-sampler-d" d="${wave(d, D_Y, D_H)}"/>`);
  for (const b of r.changes) {
    const bad = r.edges.some((e) => b > e.at - cfg.setup && b < e.at + cfg.hold);
    if (bad) out.push(`<circle class="dff-sampler-viol" cx="${x(b)}" cy="${D_Y + D_H / 2}" r="4"/>`);
  }
  if (cursor !== null) out.push(`<rect class="dff-sampler-cursor" x="${x(cursor)}" y="${D_Y - 3}" width="${CW}" height="${D_H + 6}"/>`);
  out.push(`<g class="dff-sampler-hits">${d.map((_, i) => `<rect data-cell="${i}" x="${x(i)}" y="${D_Y - 8}" width="${CW}" height="${D_H + 16}"/>`).join("")}</g>`);
  out.push(qWave(r.q, Q_Y, ROW_H));
  return out.join("");
}

const ns = (v: number) => (Number.isFinite(v) ? `${num(v, 1)} ns` : "no change");

export function edgeList(r: Result, cfg: Config = FIGURE): string {
  return r.edges
    .map((e, k) => {
      const t = e.at * cfg.step;
      const su = `<span class="${e.setupSlack < 0 ? "dff-sampler-neg" : ""}">setup slack ${ns(e.setupSlack)}</span>`;
      const ho = `<span class="${e.holdSlack < 0 ? "dff-sampler-neg" : ""}">hold slack ${ns(e.holdSlack)}</span>`;
      const res = e.ok ? `Q = ${e.q} at ${num(t + cfg.clkToQ * cfg.step, 1)} ns` : `<strong class="dff-sampler-neg">Q = X</strong> (${e.setupSlack < 0 && e.holdSlack < 0 ? "setup and hold" : e.setupSlack < 0 ? "setup" : "hold"} violated)`;
      return `<li data-ok="${e.ok}"><span class="dff-sampler-en">Edge ${k + 1}, ${num(t, 1)} ns</span> ${su}, ${ho}; ${res}</li>`;
    })
    .join("");
}

export function ariaFor(d: (0 | 1)[], cursor: number, cfg: Config = FIGURE): string {
  return `D waveform; cell at ${num(cursor * cfg.step, 1)} ns is ${d[cursor]}. Left and right arrows move, space flips the cell.`;
}

export function render(props: Props = {}): string {
  const cfg = FIGURE;
  const d = parseD(props.d, cfg);
  const r = evaluate(d, cfg);
  const width = LEFT + cfg.cells * CW + 16;
  const svgs = LAYOUTS.map((L) => {
    const h = metrics(L).HEIGHT;
    return `<svg class="dff-sampler-svg dff-sampler-${L.name}" data-layout="${L.name}" viewBox="0 0 ${width} ${h}" style="aspect-ratio:${width} / ${h}" tabindex="-1" role="application" aria-label="${esc(ariaFor(d, 0, cfg))}" aria-disabled="true">${svgBody(d, r, null, L, cfg)}</svg>`;
  });
  return `<figure class="dff-sampler" aria-label="D flip-flop timing: draw D and see what Q samples at each rising clock edge">
${svgs.join("\n")}
<div class="dff-sampler-legend" aria-hidden="true"><span><i class="dff-sampler-sw-su"></i>setup window, ${num(cfg.setup * cfg.step, 1)} ns</span><span><i class="dff-sampler-sw-ho"></i>hold window, ${num(cfg.hold * cfg.step, 1)} ns</span><span class="dff-sampler-tcq">t<sub>clk-to-Q</sub> ${num(cfg.clkToQ * cfg.step, 1)} ns, period ${num(PERIOD * cfg.step, 1)} ns</span><button type="button" name="reset" disabled>Reset D</button></div>
<ol class="dff-sampler-edges" data-part="edges" aria-live="polite">${edgeList(r, cfg)}</ol>
<figcaption>Click or drag across the D row to draw the input, in ${num(cfg.step, 1)} ns cells; the D row also takes the arrow keys and space. Q is computed from the rising edges alone: a D change inside a shaded window (red dot) makes Q unknown until the next clean edge.</figcaption>
</figure>`;
}
