// Markup for the parallelism planner: controls for the model, hardware and
// every parallel degree, then the model's per-GPU memory by category against
// the GPU's capacity, its per-step communication by mesh axis, and its step
// time and MFU. The build renders the finished figure with the controls
// disabled; client.ts recomputes on every change.

import { esc, num } from "../../shared/format";
import { GPUS, MODELS, PRECISIONS, PUBLISHED, plan, type Axis, type Config, type Plan } from "./model";

export interface Props {
  preset?: string;
  caption?: string;
}

export type State = Omit<Config, "gpu" | "model" | "precision"> & { gpu: string; model: string; precision: string; preset: string };

const BASE: State = {
  preset: "",
  gpu: "h100",
  model: "llama3-70b",
  precision: "bf16",
  world: 1024,
  tp: 8,
  cp: 1,
  pp: 4,
  ep: 1,
  seq: 8192,
  global_batch: 512,
  micro_batch: 1,
  zero: 1,
  recompute: "selective",
  schedule: "interleaved",
  v: 2,
  order: "dp-pp",
  efficiency: 0.55,
  tp_style: "megatron",
  stage_layers: null,
  overlap_ep: false,
};

export function presetState(key: string): State {
  const p = PUBLISHED[key];
  return { ...BASE, ...(p.cfg as Partial<State>), efficiency: BASE.efficiency, preset: key };
}

export function stateFrom(props: Props): State {
  return props.preset && PUBLISHED[props.preset] ? presetState(props.preset) : { ...BASE };
}

const pow2 = (lo: number, hi: number) => {
  const out: number[] = [];
  for (let x = lo; x <= hi; x *= 2) out.push(x);
  return out;
};

// Each select: its label and its options as [value, text].
type Opt = [string, string];
const n = (xs: number[]): Opt[] => xs.map((x) => [String(x), x.toLocaleString("en-US")]);

export const SELECTS: Record<string, { label: string; opts: Opt[]; numeric: boolean }> = {
  model: { label: "Model", opts: Object.entries(MODELS).map(([k, m]) => [k, m.name]), numeric: false },
  gpu: { label: "GPU and links", opts: Object.entries(GPUS).map(([k, g]) => [k, g.name]), numeric: false },
  precision: { label: "Precision", opts: Object.entries(PRECISIONS).map(([k, p]) => [k, p.name]), numeric: false },
  world: { label: "GPUs", opts: n(pow2(8, 32768)), numeric: true },
  seq: { label: "Sequence length", opts: n(pow2(2048, 131072)), numeric: true },
  global_batch: { label: "Global batch (sequences)", opts: n(pow2(16, 16384).concat([15360]).sort((a, b) => a - b)), numeric: true },
  micro_batch: { label: "Micro-batch", opts: n([1, 2, 4, 8]), numeric: true },
  tp: { label: "TP", opts: n([1, 2, 4, 8, 16]), numeric: true },
  cp: { label: "CP", opts: n([1, 2, 4, 8, 16, 32]), numeric: true },
  pp: { label: "PP", opts: n([1, 2, 4, 8, 16, 32]), numeric: true },
  ep: { label: "EP", opts: n([1, 2, 4, 8, 16, 32, 64, 128, 256]), numeric: true },
  zero: { label: "ZeRO stage", opts: [["0", "0 (DDP)"], ["1", "1 (optimizer)"], ["2", "2 (+ gradients)"], ["3", "3 (+ weights)"]], numeric: true },
  recompute: { label: "Recompute", opts: [["none", "none"], ["selective", "selective"], ["full", "full"]], numeric: false },
  schedule: { label: "Pipeline schedule", opts: [["1f1b", "1F1B"], ["interleaved", "interleaved 1F1B"], ["dualpipe", "DualPipe"]], numeric: false },
  v: { label: "Chunks per device v", opts: n([1, 2, 4, 8]), numeric: true },
  order: { label: "Mesh order (outer to inner)", opts: [["dp-pp", "PP, DP, CP, TP"], ["pp-dp", "DP, PP, CP, TP"]], numeric: false },
  overlap_ep: { label: "EP all-to-all", opts: [["false", "exposed"], ["true", "overlapped"]], numeric: false },
};

const AXIS_NAMES: Record<Axis, string> = {
  tp: "TP (AllGather / ReduceScatter)",
  cp: "CP (K, V AllGather)",
  pp: "PP (send / recv)",
  dp: "DP (gradient reduction, weight gather)",
  edp: "Expert DP (expert gradients)",
  ep: "EP (dispatch / combine all-to-all)",
};

const gb = (x: number) => num(x / 1e9, x >= 1e11 ? 0 : 1);
const pct = (x: number) => `${num(x * 100, 1)}%`;
const ms = (x: number) => (x >= 10 ? num(x * 1e3, 0) : num(x * 1e3, 1));

function memoryHtml(r: Plan): string {
  const mem = r.memory;
  const cats = [
    ["weights", "Weights", "pp-w"],
    ["grads", "Gradients", "pp-g"],
    ["optimizer", "Optimizer", "pp-o"],
    ["activations", "Activations", "pp-a"],
  ] as const;
  const scale = Math.max(r.capacity * 1.25, mem.total);
  const w = (x: number) => `${((x / scale) * 100).toFixed(3)}%`;
  const segs = cats
    .map(([k, label, cls]) => (mem[k] > 0 ? `<span class="pp-seg ${cls}" style="width:${w(mem[k])}" title="${label}: ${gb(mem[k])} GB"></span>` : ""))
    .join("");
  const legend = cats.map(([k, label, cls]) => `<span><span class="pp-key ${cls}"></span>${label} ${gb(mem[k])} GB</span>`).join("");
  const stage = r.memory_stages.length > 1 ? ` on pipeline stage ${r.memory_stage + 1} of ${r.memory_stages.length}, which holds ${num(mem.inflight, mem.inflight % 1 ? 2 : 0)} microbatches of activations at its peak` : "";
  return `<div class="pp-block">
<p class="pp-head"><strong>Memory per GPU: ${gb(mem.total)} GB</strong>${stage}. ${r.oom ? `<span class="pp-oom">Exceeds the ${gb(r.capacity)} GB capacity.</span>` : `Fits in ${gb(r.capacity)} GB.`}</p>
<div class="pp-bar"><div class="pp-track">${segs}</div><span class="pp-cap" style="left:${w(r.capacity)}" title="capacity"></span></div>
<div class="pp-legend">${legend}</div>
</div>`;
}

function commHtml(r: Plan): string {
  const rows = (Object.keys(r.comm) as Axis[]).map((ax) => {
    const e = r.comm[ax]!;
    const net = ax === "ep" && e.link === "network" && e.network_bytes !== undefined ? ` (${gb(e.network_bytes)} over the network)` : "";
    return `<tr><td>${AXIS_NAMES[ax]}</td><td>${e.link === "nvlink" ? "NVLink" : "network"}</td><td>${gb(e.bytes)}${net}</td><td>${ms(e.time)}</td><td>${ms(e.exposed)}</td></tr>`;
  });
  if (!rows.length) rows.push(`<tr><td colspan="5">No communication: one GPU.</td></tr>`);
  return `<div class="pp-block">
<p class="pp-head"><strong>Communication per GPU per step</strong>, on the pipeline stage with the most layers (sent bytes under ring algorithms; time is bytes over bandwidth plus a per-step latency).</p>
<table class="pp-table"><thead><tr><th>Axis</th><th>Link</th><th>GB sent</th><th>ms</th><th>ms exposed</th></tr></thead><tbody>${rows.join("")}</tbody></table>
</div>`;
}

function timeHtml(r: Plan, s: State): string {
  const t = r.time;
  const parts = [
    [t.compute, "Compute", "pp-c"],
    [t.bubble, "Pipeline bubble", "pp-b"],
    [t.exposed, "Exposed communication", "pp-x"],
  ] as const;
  const w = (x: number) => `${((x / t.step) * 100).toFixed(3)}%`;
  const segs = parts.map(([x, label, cls]) => (x > 0 ? `<span class="pp-seg ${cls}" style="width:${w(x)}" title="${label}: ${num(x, 2)} s"></span>` : "")).join("");
  const legend = parts.map(([x, label, cls]) => `<span><span class="pp-key ${cls}"></span>${label} ${num(x, 2)} s</span>`).join("");
  const fp8 = PRECISIONS[s.precision].fp8 ? " FP8 matmuls run at twice the BF16 rate in the model, so MFU against the BF16 peak can exceed what BF16 allows." : "";
  const pub = s.preset ? PUBLISHED[s.preset] : undefined;
  let reported = "";
  if (pub?.reportedMfu !== undefined) reported = ` Reported: ${pct(pub.reportedMfu)} MFU.`;
  if (s.preset === "deepseek-v3") {
    // Section 1: 180K H800 GPU hours per trillion tokens.
    const tokS = 1e12 / (180e3 * 3600);
    reported = ` Reported: 180K GPU hours per trillion tokens, ${num((tokS * r.flops_per_token) / 1e12, 0)} model TFLOP/s per GPU by this FLOP count.`;
  }
  const hfu = s.recompute === "full" ? `, HFU ${pct(r.hfu)}` : "";
  return `<div class="pp-block">
<p class="pp-head"><strong>Step time ${num(t.step, 2)} s: MFU ${pct(r.mfu)}${hfu}</strong>, ${num(r.model_tflops_per_gpu, 0)} model TFLOP/s per GPU, ${Math.round(r.tokens_per_s).toLocaleString("en-US")} tokens/s over the cluster, ${r.microbatches} microbatches per step.${reported}${fp8}</p>
<div class="pp-bar"><div class="pp-track">${segs}</div></div>
<div class="pp-legend">${legend}</div>
</div>`;
}

export function outputHtml(s: State): string {
  const r = plan(s);
  const errs = r.ok ? "" : `<p class="pp-err">Not a valid configuration: ${esc(r.errors.join("; "))}. The figures below are computed with the degrees rounded down and do not describe a runnable job.</p>`;
  return errs + memoryHtml(r) + commHtml(r) + timeHtml(r, s);
}

function selectHtml(name: string, s: State): string {
  const def = SELECTS[name];
  const cur = String((s as unknown as Record<string, unknown>)[name]);
  const opts = def.opts.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(t)}</option>`).join("");
  return `<label class="pp-field"><span>${esc(def.label)}</span><select name="${name}" disabled>${opts}</select></label>`;
}

export function controlsHtml(s: State): string {
  const presets = Object.entries(PUBLISHED)
    .map(([k, p]) => `<button type="button" name="preset-${k}" data-preset="${k}" aria-pressed="${s.preset === k}" disabled>${esc(p.label)}</button>`)
    .join("");
  const fields = Object.keys(SELECTS).map((k) => selectHtml(k, s)).join("");
  return `<div class="pp-presets"><span>Published configurations:</span>${presets}</div>
<div class="pp-fields">${fields}
<label class="pp-field pp-slider"><span>Achieved fraction of peak <output name="efficiency">${num(s.efficiency, 2)}</output></span><input type="range" name="efficiency" min="0.2" max="0.9" step="0.01" value="${s.efficiency}" disabled></label>
</div>`;
}

export function render(props: Props): string {
  const s = stateFrom(props);
  return `<figure class="pp" data-state="${esc(JSON.stringify(s))}">
<p class="pp-note">A model computed from closed forms, not a measurement. The achieved fraction of peak is an input; DeepSeek-V3's H800 is given the H100's peak FLOP/s.</p>
<div class="pp-controls">${controlsHtml(s)}</div>
<div class="pp-out" data-part="out">${outputHtml(s)}</div>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
