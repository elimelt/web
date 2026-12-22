// Markup for the pattern predictor: the loop's `if` with a text field for its
// outcome pattern, a timeline of the first iterations with each predictor's
// guesses, the three predictors' tables after the run, and the per-element
// time each implies beside the three measured times. The client redraws all
// of it from these functions when the pattern, p or a history length changes.

import { esc, num } from "../../shared/format";
import { MAX_H, MEASURED, nsPerElement, parse, SHOW, simulateAll, specText, type Name, type Result, type Spec } from "./model";

const P = "pattern-predictor";

export interface State {
  text: string;
  spec: Spec;
  p: number;
  h: { gshare: number; local: number };
}

export function initialState(pattern = "TTTN", gshareH = 4, localH = 4): State {
  const spec = parse(pattern) ?? { kind: "periodic", cells: [true, true, true, false] };
  const clamp = (h: number) => Math.max(1, Math.min(MAX_H, Math.round(h) || 4));
  return { text: specText(spec), spec, p: 0.5, h: { gshare: clamp(gshareH), local: clamp(localH) } };
}

export const TITLES: Record<Name, string> = { twoBit: "Two-bit counter", gshare: "gshare", local: "Local history" };

export interface Computed {
  outs: Uint8Array;
  results: Result[];
}

export function compute(s: State): Computed {
  // Each predictor runs on the same outcomes; gshare and local differ only in h.
  const g = simulateAll(s.spec, s.h.gshare, s.p);
  const l = s.h.local === s.h.gshare ? g : simulateAll(s.spec, s.h.local, s.p);
  return { outs: g.outs, results: [g.results[0], g.results[1], l.results[2]] };
}

const pct = (x: number) => (x === 0 ? "0%" : x < 0.001 ? "<0.1%" : `${num(100 * x, 1)}%`);

// ---- The timeline of the first iterations.

export function timeline(s: State, c: Computed, count: number): string {
  // The phone copy shows half as many iterations at twice the scale.
  const k2 = count <= 16 ? 2 : 1;
  const W = 640;
  const LABEL = 80 * k2;
  const cw = (W - LABEL) / count;
  const rowH = 22 * k2;
  const rows = ["if outcome", "2-bit", "gshare", "local"];
  const H = rows.length * rowH + 18 * k2;
  const L = s.spec.kind === "periodic" ? s.spec.cells.length : 0;
  const parts: string[] = [];
  rows.forEach((r, k) => parts.push(`<text class="${P}-rlabel" x="0" y="${k * rowH + 15 * k2}">${r}</text>`));
  for (let i = 0; i < count; i++) {
    const x = LABEL + i * cw;
    const out = c.outs[i];
    const editable = L > 0;
    const period = editable && i % L === 0;
    if (period) parts.push(`<line class="${P}-period" x1="${x}" x2="${x}" y1="0" y2="${rows.length * rowH}"/>`);
    parts.push(
      `<g class="${P}-out${editable ? ` ${P}-edit` : ""}${editable && i >= L ? ` ${P}-repeat` : ""}" data-i="${i}">` +
        `<rect x="${x + 1}" y="2" width="${cw - 2}" height="${rowH - 4}" rx="2" class="${out ? `${P}-t` : `${P}-n`}"/>` +
        `<text x="${x + cw / 2}" y="${15 * k2}" text-anchor="middle">${out ? "T" : "N"}</text></g>`,
    );
    c.results.forEach((r, k) => {
      const miss = r.first[i] !== out;
      const y = (k + 1) * rowH;
      parts.push(
        `<rect x="${x + 1}" y="${y + 2}" width="${cw - 2}" height="${rowH - 4}" rx="2" class="${miss ? `${P}-miss` : `${P}-hit`}"/>` +
          `<text class="${P}-guess${miss ? ` ${P}-missed` : ""}" x="${x + cw / 2}" y="${y + 15 * k2}" text-anchor="middle">${r.first[i] ? "T" : "N"}</text>`,
      );
    });
  }
  parts.push(`<text class="${P}-axis" x="${LABEL}" y="${H - 3}">iteration 1</text>`);
  parts.push(`<text class="${P}-axis" x="${W}" y="${H - 3}" text-anchor="end">${count}</text>`);
  return `<svg class="${P}-timeline ${P}-tl-${count}" viewBox="0 0 ${W} ${H}" role="img" aria-label="The first ${count} outcomes of the if and each predictor's guess; red guesses are mispredictions.">${parts.join("")}</svg>`;
}

// ---- One predictor's table.

const BOX_W = 176;
const BOX_H = 112;

function tableSvg(r: Result, h: number): string {
  const parts: string[] = [];
  const n = r.table.length;
  const used = new Set(r.used);
  const loop = new Set(r.loopUsed);
  let top = 0;
  if (r.name === "local") {
    // The if's own history register, newest outcome on the right.
    const cw = Math.min(22, BOX_W / MAX_H);
    parts.push(`<text class="${P}-small" x="0" y="11">history</text>`);
    for (let b = 0; b < h; b++) {
      const bit = (r.history >> (h - 1 - b)) & 1;
      const x = 52 + b * cw;
      parts.push(`<rect class="${bit ? `${P}-t` : `${P}-n`}" x="${x}" y="1" width="${cw - 2}" height="14" rx="2"/><text class="${P}-cell" x="${x + (cw - 2) / 2}" y="12" text-anchor="middle">${bit ? "T" : "N"}</text>`);
    }
    top = 20;
  }
  const cols = r.name === "twoBit" ? 1 : 2 ** Math.ceil(Math.log2(n) / 2);
  const rows = Math.ceil(n / cols);
  const avail = BOX_H - top;
  const cw = r.name === "twoBit" ? 60 : BOX_W / cols;
  const ch = r.name === "twoBit" ? 44 : avail / rows;
  for (let e = 0; e < n; e++) {
    const x = (e % cols) * cw;
    const y = top + Math.floor(e / cols) * ch;
    const v = r.table[e];
    const cls = [`${P}-ctr`, `${P}-c${v}`, used.has(e) ? `${P}-used` : loop.has(e) ? `${P}-loop` : `${P}-idle`].join(" ");
    parts.push(`<rect class="${cls}" x="${x + 1}" y="${y + 1}" width="${Math.max(1, cw - 2)}" height="${Math.max(1, ch - 2)}" rx="2"/>`);
    if (cw >= 20 && ch >= 14) parts.push(`<text class="${P}-cell" x="${x + cw / 2}" y="${y + ch / 2 + 4}" text-anchor="middle">${v}</text>`);
  }
  if (r.name === "twoBit") parts.push(`<text class="${P}-small" x="70" y="18">one counter</text><text class="${P}-small" x="70" y="32">for the if</text>`);
  const label = r.name === "twoBit" ? "the if's counter" : `${n} counters`;
  return `<svg class="${P}-table" viewBox="0 0 ${BOX_W} ${r.name === "twoBit" ? 48 : BOX_H}" role="img" aria-label="${esc(TITLES[r.name])}: ${label} after the run">${parts.join("")}</svg>`;
}

export function card(s: State, r: Result, enabled: boolean): string {
  const name = r.name;
  const dis = enabled ? "" : " disabled";
  const stepper =
    name === "twoBit"
      ? `<span class="${P}-hist">no history</span>`
      : `<span class="${P}-hist"><button type="button" name="${name}-less" aria-label="Fewer ${TITLES[name]} history bits"${dis}>−</button>` +
        `<output name="${name}-h">h = ${s.h[name]}</output>` +
        `<button type="button" name="${name}-more" aria-label="More ${TITLES[name]} history bits"${dis}>+</button></span>`;
  const loop = r.loopMisses ? `, loop branch ${pct(r.loopMisses / r.measured)}` : "";
  return (
    `<div class="${P}-card" data-part="card-${name}">` +
    `<div class="${P}-head"><strong>${TITLES[name]}</strong>${stepper}</div>` +
    tableSvg(r, s.h[name as "gshare"] ?? 0) +
    `<p class="${P}-stat" data-part="stat-${name}">Mispredicts <strong>${pct(r.ifMisses / r.measured)}</strong>${loop}` +
    `<br><strong>${num(nsPerElement(r.rate), 2)} ns</strong> per element</p>` +
    `</div>`
  );
}

// ---- Predicted against measured.

export function bars(c: Computed, phone = false): string {
  const rows: [string, number, string][] = [
    ...c.results.map((r) => [`${TITLES[r.name]}, model`, nsPerElement(r.rate), "model"] as [string, number, string]),
    ["br_sort, measured", MEASURED.sorted, "measured"],
    ["br_less, measured", MEASURED.branchless, "branchless"],
    ["br_rand, measured", MEASURED.random, "measured"],
  ];
  const k2 = phone ? 1.8 : 1;
  const W = 640;
  const left = 170 * k2;
  const max = 4.4;
  const rowH = 19 * k2;
  const x = (v: number) => left + (v / max) * (W - left - 50 * k2);
  const parts: string[] = [];
  for (let t = 0; t <= 4; t++) {
    parts.push(`<line class="${P}-grid" x1="${x(t)}" x2="${x(t)}" y1="0" y2="${rows.length * rowH}"/><text class="${P}-axis" x="${x(t)}" y="${rows.length * rowH + 13 * k2}" text-anchor="middle">${t}</text>`);
  }
  parts.push(`<text class="${P}-axis" x="${W - 2}" y="${rows.length * rowH + 30 * k2}" text-anchor="end">ns per element</text>`);
  rows.forEach(([label, v, kind], k) => {
    const y = k * rowH;
    parts.push(
      `<text class="${P}-blabel" x="${left - 8}" y="${y + 13 * k2}" text-anchor="end">${esc(label)}</text>` +
        `<rect class="${P}-bar ${P}-bar-${kind}" x="${left}" y="${y + 3 * k2}" width="${Math.max(1, x(v) - left)}" height="${rowH - 6 * k2}" rx="2"/>` +
        `<text class="${P}-bval" x="${x(v) + 5}" y="${y + 13 * k2}">${num(v, 2)}</text>`,
    );
  });
  return `<svg class="${P}-bars ${P}-bars-${phone ? "phone" : "wide"}" viewBox="0 0 ${W} ${rows.length * rowH + 34 * k2}" role="img" aria-label="Per-element time implied by each predictor's misprediction rate, beside the three measured variants.">${parts.join("")}</svg>`;
}

export function body(s: State, c: Computed, enabled: boolean): { timelines: string; cards: string; bars: string } {
  return {
    timelines: timeline(s, c, SHOW) + timeline(s, c, 16),
    cards: c.results.map((r) => card(s, r, enabled)).join(""),
    bars: bars(c) + bars(c, true),
  };
}

export const EXAMPLES: [string, string][] = [
  ["TTTN", "TTTN"],
  ["TN", "TN"],
  ["TTNTN", "TTNTN"],
  ["TTTTNNNN", "TTTTNNNN"],
  ["sorted", "sorted (T for half the array, then N)"],
  ["r", "random"],
];

export function render(props: { pattern?: unknown; h?: unknown } = {}): string {
  const s = initialState(typeof props.pattern === "string" ? props.pattern : "TTTN", Number(props.h) || 4, Number(props.h) || 4);
  const c = compute(s);
  const b = body(s, c, false);
  const options = EXAMPLES.map(([v, label]) => `<option value="${v}">${esc(label)}</option>`).join("");
  return [
    `<figure class="${P}">`,
    `<div class="${P}-input">`,
    `<code class="${P}-code">if (array[i] &lt; threshold)</code>`,
    `<label class="${P}-field">outcomes, repeating <input type="text" name="pattern" value="${esc(s.text)}" size="12" maxlength="24" spellcheck="false" autocomplete="off" disabled></label>`,
    `<label class="${P}-field">examples <select name="example" disabled><option value="">choose</option>${options}</select></label>`,
    `<label class="${P}-field ${P}-p"${s.spec.kind === "random" ? "" : " hidden"}>P(taken) <input type="range" name="p" min="0" max="1" step="0.05" value="${s.p}" disabled><output name="p-out">${num(s.p, 2)}</output></label>`,
    `</div>`,
    `<p class="${P}-hint" data-part="hint">Type T and N, <code>r</code> for random outcomes, or <code>sorted</code>. Click a cell of the first row to flip that letter.</p>`,
    `<div class="${P}-tl" data-part="timeline">${b.timelines}</div>`,
    `<div class="${P}-cards" data-part="cards">${b.cards}</div>`,
    `<div class="${P}-barwrap" data-part="bars">${b.bars}</div>`,
    `<figcaption>Simulated predictors on the outcomes above, with the loop's own always-taken branch between them. Rates are measured after 4,096 warm-up iterations (over the whole run for sorted). In the tables, blue counters predict taken and orange not taken, darker when saturated; outlined entries are the ones the <code>if</code> uses, and dashed ones in gshare are used only by the loop branch. Time per element is 0.85 ns plus 3.8 ns per misprediction, the two figures derived from the measured rows.</figcaption>`,
    `</figure>`,
  ].join("");
}
