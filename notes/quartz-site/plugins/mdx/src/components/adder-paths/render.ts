// Markup for the adder figure: the carry network drawn on a time axis (each
// node at the gate depth of its output), its nodes filled once the unit-delay
// simulation has settled them by time t, the longest path in orange, and a
// table of gate counts and depths for the three networks at this width.

import { esc } from "../../shared/format";
import { mulberry32 } from "../../shared/random";
import {
  ARCH_NAME,
  bit,
  build,
  presetOf,
  randomBits,
  SHOWN,
  timing,
  WIDTHS,
  type Adder,
  type Arch,
  type Timing,
} from "./model";

export interface Props {
  arch?: unknown;
  width?: unknown;
}

export interface State {
  arch: Arch;
  W: number;
  a: bigint;
  b: bigint;
  t: number;
}

export const VW = 640;
const LEFT = 54;
const RIGHT = 12;
const TOP = 34;
const BOTTOM = 16;

/** The time axis runs to the ripple-carry depth, the largest of the three networks. */
export const axisMax = (W: number): number => build("ripple", W).maxDepth;

export interface Layout {
  W: number;
  colW: number;
  rowH: number;
  height: number;
  size: number;
  x: (col: number) => number;
  y: (t: number) => number;
}

export function layout(W: number): Layout {
  const T = axisMax(W);
  const colW = Math.min(64, (VW - LEFT - RIGHT) / (W + 1));
  const rowH = Math.min(26, 380 / T);
  const span = colW * (W + 1);
  const x0 = LEFT + (VW - LEFT - RIGHT - span) / 2;
  // Bit 0 on the right, carry-out (column W) on the left.
  const x = (col: number) => x0 + (W - col + 0.5) * colW;
  const y = (t: number) => TOP + t * rowH;
  const size = Math.max(5, Math.min(14, rowH * 0.8, colW * 0.6));
  return { W, colW, rowH, height: Math.ceil(TOP + T * rowH + BOTTOM + rowH * 0.6), size, x, y };
}

/**
 * Drawn y of a node: the time axis at its output's gate depth. s_0 is p_0, so
 * it is drawn just below column 0's p/g node, which computes it.
 */
export const nodeY = (ad: Adder, L: Layout, id: number): number => {
  const n = ad.nodes[id];
  const y = L.y(ad.depth[n.out]);
  return n.kind === "sum" && n.col === 0 ? y + Math.max(L.rowH * 0.5, L.size * 1.2) : y;
};

function tickStep(rowH: number): number {
  for (const s of [1, 2, 5, 10, 20]) if (s * rowH >= 22) return s;
  return 20;
}

export function diagram(ad: Adder, tm: Timing, t: number): string {
  const L = layout(ad.W);
  const { x, y, size } = L;
  const T = axisMax(ad.W);
  const crit = new Set<string>();
  for (let i = 1; i < ad.critical.length; i++) crit.add(`${ad.critical[i - 1]}>${ad.critical[i]}`);
  const onCrit = new Set(ad.critical);
  const known = (sig: number) => tm.settle[sig] <= t;
  const out: string[] = [
    `<svg viewBox="0 0 ${VW} ${L.height}" class="ap-chart" style="aspect-ratio: ${VW} / ${L.height}" role="img" aria-label="${esc(
      `${ARCH_NAME[ad.arch]} carry network for ${ad.W}-bit addition, each node drawn at the gate delay at which its output is computed`,
    )}">`,
  ];

  // Time axis.
  const step = tickStep(L.rowH);
  const mid = (y(0) + y(T)) / 2;
  out.push(`<text class="ap-axis" x="16" y="${mid.toFixed(1)}" text-anchor="middle" transform="rotate(-90 16 ${mid.toFixed(1)})">gate delays</text>`);
  for (let k = 0; k <= T; k += step) {
    out.push(`<line class="ap-grid" x1="${LEFT - 4}" x2="${VW - RIGHT}" y1="${y(k)}" y2="${y(k)}"/>`);
    out.push(`<text class="ap-tick" x="${LEFT - 8}" y="${y(k) + 4}" text-anchor="end">${k}</text>`);
  }
  // Bit labels.
  const every = ad.W <= 16 ? 1 : 4;
  for (let c = 0; c < ad.W; c += every) out.push(`<text class="ap-bit" x="${x(c)}" y="${TOP - 18}" text-anchor="middle">${c}</text>`);
  out.push(`<text class="ap-bit" x="${x(ad.W)}" y="${TOP - 18}" text-anchor="middle">c</text>`);

  // Edges: inputs to the p/g nodes, then every node's fanin.
  const edge = (x1: number, y1: number, x2: number, y2: number, cls: string) =>
    `<line class="${cls}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
  const lines: string[] = [];
  const hot: string[] = [];
  ad.nodes.forEach((n, id) => {
    if (n.kind === "pg") {
      const cls = onCrit.has(id) && ad.critical[0] === id ? "ap-edge ap-crit" : "ap-edge";
      (cls.includes("crit") ? hot : lines).push(edge(x(n.col), y(0), x(n.col), nodeY(ad, L, id), cls));
    }
    for (const f of n.from) {
      const src = ad.nodes[f];
      const isCrit = crit.has(`${f}>${id}`);
      const cls = `ap-edge${known(src.out) ? "" : " ap-wait"}${isCrit ? " ap-crit" : ""}`;
      (isCrit ? hot : lines).push(edge(x(src.col), nodeY(ad, L, f), x(n.col), nodeY(ad, L, id), cls));
    }
  });
  out.push(...lines, ...hot);

  // The current time.
  out.push(`<line class="ap-now" x1="${LEFT - 4}" x2="${VW - RIGHT}" y1="${y(t)}" y2="${y(t)}"/>`);

  // Nodes: squares for p/g and prefix cells (showing g or the group G), circles for sums.
  ad.nodes.forEach((n, id) => {
    const cx = x(n.col);
    const cy = nodeY(ad, L, id);
    const state = known(n.out) ? (tm.value[n.out] ? "ap-one" : "ap-zero") : "ap-unk";
    const cls = `ap-node ${state}${onCrit.has(id) ? " ap-oncrit" : ""}`;
    if (n.kind === "sum") out.push(`<circle class="${cls}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(size * 0.55).toFixed(1)}"/>`);
    else {
      const s = n.kind === "pg" ? size * 0.8 : size;
      out.push(`<rect class="${cls}" x="${(cx - s / 2).toFixed(1)}" y="${(cy - s / 2).toFixed(1)}" width="${s.toFixed(1)}" height="${s.toFixed(1)}" rx="1.5"/>`);
    }
  });
  out.push(`</svg>`);
  return out.join("");
}

/** MSB-first binary in groups of four. */
export function binary(x: bigint, bits: number): string {
  let s = "";
  for (let i = bits - 1; i >= 0; i--) {
    s += bit(x, i) ? "1" : "0";
    if (i > 0 && i % 4 === 0) s += " ";
  }
  return s;
}

export function operands(st: State, ad: Adder, tm: Timing): string {
  const shown = ad.sums.map((sig, i) => (tm.settle[sig] <= st.t ? (tm.value[sig] ? "1" : "0") : "?"));
  let partial = "";
  for (let i = ad.W; i >= 0; i--) {
    partial += shown[i];
    if (i > 0 && i % 4 === 0) partial += " ";
  }
  return (
    `<span class="ap-op"><span class="ap-name">a</span><code>${binary(st.a, st.W)}</code></span>` +
    `<span class="ap-op"><span class="ap-name">b</span><code>${binary(st.b, st.W)}</code></span>` +
    `<span class="ap-op"><span class="ap-name">s</span><code>${partial}</code></span>`
  );
}

export function summary(st: State, ad: Adder, tm: Timing): string {
  return (
    `All ${ad.W + 1} sum bits are known after <b>${tm.done}</b> gate delays for these operands. ` +
    `The longest path through the ${esc(ARCH_NAME[ad.arch])} network is <b>${ad.maxDepth}</b> gates (orange), ` +
    `which bounds the delay for any operands.`
  );
}

export function table(st: State): string {
  const rows = SHOWN.map((arch) => {
    const ad = build(arch, st.W);
    const cls = arch === st.arch ? ` class="ap-sel"` : "";
    return `<tr${cls}><th scope="row">${esc(ARCH_NAME[arch])}</th><td>${ad.total}</td><td>${ad.maxDepth}</td></tr>`;
  }).join("");
  return (
    `<table class="ap-table"><thead><tr><th scope="col">${st.W}-bit network</th><th scope="col">2-input gates</th><th scope="col">Depth</th></tr></thead>` +
    `<tbody>${rows}</tbody></table>`
  );
}

export function body(st: State): { diagram: string; operands: string; summary: string; table: string } {
  const ad = build(st.arch, st.W);
  const tm = timing(ad, st.a, st.b);
  return { diagram: diagram(ad, tm, st.t), operands: operands(st, ad, tm), summary: summary(st, ad, tm), table: table(st) };
}

/** The operands a page shows first: seeded, so the build and the script agree. */
export const SEED = 20261207;
export function initialState(props: Props): State {
  const { arch, W } = presetOf(props.arch, props.width);
  const rand = mulberry32(SEED + W);
  return { arch, W, a: randomBits(W, rand), b: randomBits(W, rand), t: axisMax(W) };
}

export const tOut = (t: number): string => `${t} gate delay${t === 1 ? "" : "s"}`;

const group = (label: string, items: [string, string][], name: string, pressed: string) =>
  `<div class="ap-group" role="group" aria-label="${esc(label)}"><span class="ap-label">${esc(label)}</span>` +
  items
    .map(([v, text]) => `<button type="button" name="${name}" value="${v}" aria-pressed="${v === pressed}" disabled>${esc(text)}</button>`)
    .join("") +
  `</div>`;

export function render(props: Props = {}): string {
  const st = initialState(props);
  const v = body(st);
  const T = axisMax(st.W);
  return `<figure class="ap" data-arch="${st.arch}" data-width="${st.W}">
<div class="ap-controls">
${group("Network", SHOWN.map((a) => [a, ARCH_NAME[a]]), "arch", st.arch)}
${group("Width", WIDTHS.map((w) => [String(w), String(w)]), "width", String(st.W))}
<div class="ap-group" role="group" aria-label="Operands"><span class="ap-label">Operands</span><button type="button" name="random" disabled>Random</button><button type="button" name="worst" disabled>Longest carry</button></div>
<div class="ap-time"><label class="ap-slider"><span><span>Time <i>t</i></span> <output name="t-out">${tOut(st.t)}</output></span><input type="range" name="t" min="0" max="${T}" step="1" value="${st.t}" disabled></label><button type="button" name="play" disabled>Play</button></div>
</div>
<div class="ap-ops" data-part="operands">${v.operands}</div>
<div class="ap-plot" data-part="diagram">${v.diagram}</div>
<p class="ap-legend"><span class="ap-key ap-key-one"></span>1 <span class="ap-key ap-key-zero"></span>0 <span class="ap-key ap-key-unk"></span>not yet known <span class="ap-key ap-key-crit"></span>longest path</p>
<p class="ap-summary" data-part="summary" aria-live="polite">${v.summary}</p>
<div data-part="table">${v.table}</div>
<figcaption>Unit-delay simulation of an adder built from 2-input AND, OR and XOR gates, as Yosys builds <code>a + b</code> with each carry network. Squares are each bit's generate <i>g</i> (top row) and the prefix cells' group generate <i>G</i>; circles are the sum bits, with the carry-out in column c. Each node sits at the gate delay at which its output is computed; at time <i>t</i> a node is filled once its inputs have determined it. Gate counts and depths match Yosys's <code>stat</code> and <code>ltp</code> for the same netlists.</figcaption>
</figure>`;
}
