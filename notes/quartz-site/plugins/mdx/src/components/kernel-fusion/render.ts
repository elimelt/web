// Markup for the kernel fusion figure: the operator chain of one Llama 2 7B
// decoder layer with a button on every seam between neighbours, a roofline
// with one point per resulting kernel, a bar of the layer's time bound, and
// a readout of the selected kernel. Desktop and phone rooflines are both
// rendered; CSS shows one.

import { esc } from "../../shared/format";
import {
  BATCHES,
  LENGTHS,
  MACHINES,
  NOPS,
  OPS,
  TENSOR_NAMES,
  attainable,
  evaluate,
  kernelsOf,
  unfused,
  type Config,
  type Fused,
  type Kernel,
  type MachineId,
  type Phase,
} from "./model";
import summaryJson from "../../../../../../content/ml/serving-systems/performance-modeling/roofline-summary.json";

export interface State {
  config: Config;
  fused: Fused;
  /** The operator whose kernel the readout describes. */
  selected: number;
}

export function initialState(props: Record<string, unknown> = {}): State {
  const phase: Phase = props.phase === "decode" ? "decode" : "prefill";
  const batch = BATCHES.includes(Number(props.batch)) ? Number(props.batch) : 1;
  const len = LENGTHS.includes(Number(props.len)) ? Number(props.len) : 4096;
  const machine: MachineId = props.machine === "cpu" ? "cpu" : "h100";
  return { config: { phase, batch, len, machine }, fused: unfused(), selected: 8 };
}

// ---- Number formatting.

const sig = (v: number, n = 3): string => {
  if (v === 0) return "0";
  const s = Number(v.toPrecision(n));
  return Math.abs(s) >= 1e4 ? s.toLocaleString("en-US") : String(s);
};
export function time(sec: number): string {
  if (sec >= 1) return `${sig(sec)} s`;
  if (sec >= 1e-3) return `${sig(sec * 1e3)} ms`;
  return `${sig(sec * 1e6)} µs`;
}
export function bytesText(b: number): string {
  if (b >= 1e9) return `${sig(b / 1e9)} GB`;
  if (b >= 1e6) return `${sig(b / 1e6)} MB`;
  return `${sig(b / 1e3)} kB`;
}
export function flopsText(fl: number): string {
  if (fl >= 1e12) return `${sig(fl / 1e12)} TFLOP`;
  if (fl >= 1e9) return `${sig(fl / 1e9)} GFLOP`;
  return `${sig(fl / 1e6)} MFLOP`;
}
const intensityText = (i: number): string => (i >= 10 ? sig(i, 3) : i >= 1 ? i.toFixed(1) : i.toFixed(2));

// ---- The chain.

const kernelIndex = (fused: Fused): number[] => {
  const idx: number[] = [];
  kernelsOf(fused).forEach(([a, b], k) => {
    for (let i = a; i <= b; i++) idx[i] = k;
  });
  return idx;
};

export function chainHtml(s: State, disabled: boolean): string {
  const ev = evaluate(s.config, s.fused);
  const idx = kernelIndex(s.fused);
  const sel = idx[s.selected];
  const out: string[] = [];
  for (let i = 0; i < NOPS; i++) {
    const k = ev.kernels[idx[i]];
    const op = OPS[i];
    out.push(
      `<span class="kernel-fusion-cell">`,
      `<button type="button" name="op" value="${i}" class="kernel-fusion-op kernel-fusion-${k.bound}${idx[i] % 2 ? " kernel-fusion-odd" : ""}" aria-pressed="${idx[i] === sel}" aria-label="${esc(op.name)}, in kernel ${idx[i] + 1}; show its kernel"${disabled ? " disabled" : ""}><span class="kernel-fusion-k">K${idx[i] + 1}</span>${esc(op.label)}</button>`,
    );
    if (i < NOPS - 1) {
      const f = s.fused[i];
      out.push(
        `<button type="button" name="seam" value="${i}" class="kernel-fusion-seam${f ? " kernel-fusion-joined" : ""}" aria-pressed="${f}" aria-label="${f ? "Split" : "Fuse"} ${esc(op.name)} and ${esc(OPS[i + 1].name)}" title="${f ? "Split" : "Fuse"}"${disabled ? " disabled" : ""}><span aria-hidden="true">${f ? "" : "+"}</span></button>`,
      );
    }
    out.push(`</span>`);
  }
  return out.join("");
}

// ---- The roofline.

export const WIDTHS = [640, 360] as const;
const H = 250;
const X0 = Math.log10(0.05);
const X1 = Math.log10(1e4);

interface Axes {
  W: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  y0: number;
  y1: number;
}

function axes(s: State, W: number): Axes {
  const m = MACHINES[s.config.machine];
  return {
    W,
    left: W > 500 ? 58 : 46,
    right: 12,
    top: 12,
    bottom: H - 34,
    y0: Math.log10(attainable(m, 10 ** X0) / 2),
    y1: Math.log10(m.peak * 1e9 * 2.2),
  };
}
const sx = (a: Axes, i: number) => a.left + ((Math.log10(i) - X0) / (X1 - X0)) * (a.W - a.left - a.right);
const sy = (a: Axes, fl: number) => a.top + (1 - (Math.log10(fl) - a.y0) / (a.y1 - a.y0)) * (a.bottom - a.top);

const rateText = (fl: number): string => (fl >= 1e12 ? `${sig(fl / 1e12, 2)} T` : fl >= 1e9 ? `${sig(fl / 1e9, 2)} G` : `${sig(fl / 1e6, 2)} M`);

type Sweep = { intensity: number; median: number }[];
const SWEEP: Sweep = (summaryJson as { threads: Record<string, { sweep: Record<string, Sweep> }> }).threads["4"].sweep.DRAM;

export function svg(s: State, W: number, ev = evaluate(s.config, s.fused)): string {
  const a = axes(s, W);
  const m = MACHINES[s.config.machine];
  const narrow = W < 500;
  const out: string[] = [];
  // Grid: decades of intensity, decades of FLOP/s.
  for (let e = Math.ceil(X0); e <= X1; e++) {
    const x = sx(a, 10 ** e);
    out.push(`<line class="kernel-fusion-grid" x1="${x}" x2="${x}" y1="${a.top}" y2="${a.bottom}"/>`);
    if (!narrow || e % 2 === 0) out.push(`<text class="kernel-fusion-lab" x="${x}" y="${a.bottom + 14}" text-anchor="${e === X1 ? "end" : "middle"}">${10 ** e >= 1 ? sig(10 ** e) : String(10 ** e)}</text>`);
  }
  for (let e = Math.ceil(a.y0); e <= a.y1; e++) {
    const y = sy(a, 10 ** e);
    out.push(`<line class="kernel-fusion-grid" x1="${a.left}" x2="${W - a.right}" y1="${y}" y2="${y}"/>`);
    if (!narrow || e % 2 === 0) out.push(`<text class="kernel-fusion-lab" x="${a.left - 5}" y="${y + 3.5}" text-anchor="end">${rateText(10 ** e)}</text>`);
  }
  out.push(`<text class="kernel-fusion-lab" x="${(a.left + W - a.right) / 2}" y="${H - 4}" text-anchor="middle">FLOP per byte moved (log)</text>`);
  out.push(`<text class="kernel-fusion-lab" x="${a.left - 5}" y="${a.top - 2}" text-anchor="end">FLOP/s</text>`);
  // The roof.
  const ridge = m.peak / m.bw;
  const pts = [10 ** X0, ridge, 10 ** X1].map((i) => `${sx(a, i).toFixed(1)},${sy(a, attainable(m, i)).toFixed(1)}`);
  out.push(`<polyline class="kernel-fusion-roof" points="${pts.join(" ")}"/>`);
  const rx = sx(a, ridge);
  out.push(`<line class="kernel-fusion-ridge" x1="${rx}" x2="${rx}" y1="${sy(a, m.peak * 1e9)}" y2="${a.bottom}"/>`);
  out.push(`<text class="kernel-fusion-rooflab" x="${rx + 4}" y="${a.bottom - 6}">ridge ${sig(ridge)}</text>`);
  // The measured sweep from DRAM, as context on the measured machine.
  if (m.measured) {
    for (const p of SWEEP) {
      out.push(`<circle class="kernel-fusion-sweep" cx="${sx(a, p.intensity)}" cy="${sy(a, p.median * 1e9)}" r="2.2"><title>measured sweep kernel from DRAM: ${p.intensity} FLOP/B, ${p.median} GFLOP/s</title></circle>`);
    }
  }
  // Each unfused operator as a hollow ghost, then each kernel as a labelled point on the roof.
  const ghosts = evaluate(s.config, new Array(NOPS - 1).fill(false)).kernels;
  for (const g of ghosts) {
    const i = Math.min(10 ** X1, Math.max(10 ** X0, g.intensity));
    out.push(`<circle class="kernel-fusion-ghost" cx="${sx(a, i)}" cy="${sy(a, attainable(m, i))}" r="3.5"/>`);
  }
  // Kernels that land within a few pixels of each other share one label:
  // up and to the left of a memory-bound point (the empty side of the
  // diagonal), below a compute-bound one; a label is pushed further out until
  // it clears those already placed.
  const groups: { x: number; y: number; bound: string; names: string[]; tips: string[] }[] = [];
  ev.kernels.forEach((k, n) => {
    const i = Math.min(10 ** X1, Math.max(10 ** X0, k.intensity));
    const x = sx(a, i);
    const y = sy(a, attainable(m, i));
    const tip = `K${n + 1}: ${intensityText(k.intensity)} FLOP/B, ${k.bound} bound`;
    const g = groups.find((q) => q.bound === k.bound && Math.hypot(q.x - x, q.y - y) < 7);
    if (g) {
      g.names.push(`K${n + 1}`);
      g.tips.push(tip);
    } else groups.push({ x, y, bound: k.bound, names: [`K${n + 1}`], tips: [tip] });
  });
  const labels: { x0: number; x1: number; y: number }[] = [];
  for (const g of groups) {
    const text = g.names.join(" ");
    const wide = text.length * 6.2;
    const compute = g.bound === "compute";
    // A memory-bound label that would cross the axis goes below and to the right instead.
    const right = !compute && g.x - 8 - wide < a.left + 2;
    const x0 = compute ? g.x - wide / 2 : right ? g.x + 8 : g.x - 8 - wide;
    let ly = compute ? g.y + 18 : right ? g.y + 15 : g.y - 6;
    while (labels.some((l) => l.x0 < x0 + wide + 3 && x0 < l.x1 + 3 && Math.abs(l.y - ly) < 11)) ly += compute || right ? 11 : -11;
    labels.push({ x0, x1: x0 + wide, y: ly });
    out.push(
      `<g class="kernel-fusion-pt kernel-fusion-${g.bound}"><circle cx="${g.x}" cy="${g.y}" r="5"/><text x="${compute ? g.x : right ? g.x + 8 : g.x - 8}" y="${ly}" text-anchor="${compute ? "middle" : right ? "start" : "end"}">${text}</text><title>${esc(g.tips.join("; "))}</title></g>`,
    );
  }
  return `<svg class="kernel-fusion-svg kernel-fusion-w${W}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Roofline of the ${esc(m.label)} with one point per kernel">${out.join("")}</svg>`;
}

export const plots = (s: State, ev = evaluate(s.config, s.fused)): string => WIDTHS.map((w) => svg(s, w, ev)).join("");

// ---- The time bar and the readout.

export function barHtml(s: State, ev = evaluate(s.config, s.fused)): string {
  const base = evaluate(s.config, new Array(NOPS - 1).fill(false)).time;
  const segs = ev.kernels
    .map((k, n) => {
      const pct = (100 * k.time) / base;
      return `<span class="kernel-fusion-seg kernel-fusion-${k.bound}" style="width:${pct.toFixed(3)}%" title="K${n + 1}: ${time(k.time)}">${pct > 6 ? `K${n + 1}` : ""}</span>`;
    })
    .join("");
  const saved = 1 - ev.time / base;
  const mem = ev.kernels.filter((k) => k.bound === "memory").reduce((x, k) => x + k.time, 0);
  return (
    `<div class="kernel-fusion-bar" role="img" aria-label="Layer time bound ${time(ev.time)} against ${time(base)} unfused">${segs}</div>` +
    `<p class="kernel-fusion-total">Layer bound <strong>${time(ev.time)}</strong> in ${ev.kernels.length} ${ev.kernels.length === 1 ? "kernel" : "kernels"}; unfused ${time(base)}${saved > 5e-4 ? `, ${(saved * 100).toFixed(saved < 0.01 ? 2 : 1)}% less` : ""}. Memory-bound kernels take ${time(mem)} of it. FLOPs stay at ${flopsText(ev.flops)}; traffic is ${bytesText(ev.bytes)}.</p>`
  );
}

const list = (ts: string[]): string => [...new Set(ts.map((t) => TENSOR_NAMES[t]))].join(", ") || "nothing";

export function readout(s: State, ev = evaluate(s.config, s.fused)): string {
  const idx = kernelIndex(s.fused);
  const n = idx[s.selected];
  const k: Kernel = ev.kernels[n];
  const ops = OPS.slice(k.first, k.last + 1);
  const inside = ops.flatMap((o) => o.writes).filter((t) => !k.writes.includes(t));
  const name = ops.map((o) => o.label).join(" + ");
  return (
    `<p><strong>K${n + 1}</strong> (${esc(name)}): ${flopsText(k.flops)}, ${bytesText(k.bytes)} moved, ${intensityText(k.intensity)} FLOP/B, <span class="kernel-fusion-t${k.bound}">${k.bound} bound</span> at ${time(k.time)}.</p>` +
    `<p>Reads ${esc(list(k.reads))}; writes ${esc(list(k.writes))}.${inside.length ? ` Kept on chip: ${esc(list(inside))}.` : ""}</p>`
  );
}

const option = (v: number | string, label: string, sel: boolean) => `<option value="${v}"${sel ? " selected" : ""}>${label}</option>`;

export function caption(s: State): string {
  const m = MACHINES[s.config.machine];
  return m.measured
    ? `Model, computed in your browser. Roofs measured on the four-core CPU (${sig(m.peak)} GFLOP/s FP32, ${sig(m.bw)} GB/s from DRAM), with the measured DRAM sweep as small grey dots; the layer is in FP32. `
    : `Model, computed in your browser, from NVIDIA's datasheet roofs for the H100 SXM (989 dense BF16 TFLOP/s, 3.35 TB/s); the layer is in BF16. `;
}
const CAPTION_REST =
  "Click a seam (+) to fuse two neighbouring operators into one kernel, or a joined seam to split them; click an operator to describe its kernel. A kernel moves each tensor it reads and each tensor it writes for later kernels or the KV cache once, and keeps the rest on chip; the bound assumes every fused kernel can, and ignores launch overhead and softmax. Hollow circles are the unfused operators; blue kernels are memory bound, orange compute bound. The bar is the layer's time bound, sum over kernels of max(FLOPs/peak, bytes/bandwidth), against the unfused layer.";

export function render(props: Record<string, unknown> = {}): string {
  const s = initialState(props);
  const ev = evaluate(s.config, s.fused);
  const c = s.config;
  return [
    `<figure class="kernel-fusion" data-phase="${c.phase}" data-batch="${c.batch}" data-len="${c.len}" data-machine="${c.machine}">`,
    `<div class="kernel-fusion-chain">`,
    `<div class="kernel-fusion-head">`,
    `<span class="kernel-fusion-phase" role="group" aria-label="Phase">${(["prefill", "decode"] as const).map((p) => `<button type="button" name="phase" value="${p}" aria-pressed="${p === c.phase}" disabled>${p}</button>`).join("")}</span>`,
    `<label><span>batch</span><select name="batch" disabled>${BATCHES.map((b) => option(b, String(b), b === c.batch)).join("")}</select></label>`,
    `<label><span data-part="lenlabel">${c.phase === "decode" ? "cached tokens" : "prompt tokens"}</span><select name="len" disabled>${LENGTHS.map((l) => option(l, l.toLocaleString("en-US"), l === c.len)).join("")}</select></label>`,
    `<label><span>roofs</span><select name="machine" disabled>${(["h100", "cpu"] as const).map((id) => option(id, MACHINES[id].label, id === c.machine)).join("")}</select></label>`,
    `</div>`,
    `<div class="kernel-fusion-ops" data-part="ops" role="group" aria-label="Operators of one Llama 2 7B decoder layer">${chainHtml(s, true)}</div>`,
    `<div class="kernel-fusion-presets"><button type="button" name="preset" value="none" disabled>Split all</button><button type="button" name="preset" value="common" disabled>Elementwise into GEMMs</button><button type="button" name="preset" value="all" disabled>One kernel</button></div>`,
    `</div>`,
    `<div class="kernel-fusion-plot" data-part="plot">${plots(s, ev)}</div>`,
    `<div class="kernel-fusion-time" data-part="bar">${barHtml(s, ev)}</div>`,
    `<div class="kernel-fusion-readout" data-part="readout" aria-live="polite">${readout(s, ev)}</div>`,
    `<figcaption><span data-part="caption">${caption(s)}</span>${CAPTION_REST}</figcaption>`,
    `</figure>`,
  ].join("");
}
