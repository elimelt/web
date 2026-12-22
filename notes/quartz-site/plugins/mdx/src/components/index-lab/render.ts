// Markup for the index lab: the transpose kernel's index expressions as
// editable code, one warp's lanes drawn against the sectors or banks each
// memory line touches, and the costs of the whole 8192 x 8192 launch next to
// the course demo's kernels. The build renders the whole figure for its
// preset; the client recomputes from the same functions on every edit.

import { esc } from "../../shared/format";
import {
  LANES,
  N_CHECK,
  N_COUNT,
  PRESETS,
  SAMPLE,
  PYTORCH_MS,
  banks,
  check,
  compile,
  costs,
  sectors,
  warpAccess,
  type Check,
  type Compiled,
  type CompileResult,
  type Costs,
  type Field,
  type Preset,
  type Source,
} from "./model";

export interface State {
  preset: Preset;
  src: Source;
}

export const presetById = (id: unknown): Preset => PRESETS.find((p) => p.id === id) ?? PRESETS[0];

export function initialState(id: unknown): State {
  const preset = presetById(id);
  return { preset, src: structuredCloneSource(preset.src) };
}

export const structuredCloneSource = (s: Source): Source => ({ ...s, tile: s.tile ? { ...s.tile } : null });

// ---- The code ------------------------------------------------------------------

const field = (name: Field, value: string, label: string) =>
  `<input class="index-lab-expr" type="text" name="${name}" value="${esc(value)}" size="${Math.max(4, value.length)}" spellcheck="false" autocomplete="off" aria-label="${esc(label)}" disabled>`;

const diagramSlot = (name: string) => `<div class="index-lab-diagram" data-part="d-${name}"></div>`;

/** The kernel as code, with its index expressions as inputs and a diagram slot under each memory line. */
export function code(st: State): string {
  const s = st.src;
  const l = st.preset.launch;
  const lines: string[] = [];
  const ln = (html: string, indent = 0) => `<div class="index-lab-line" style="--indent:${indent}">${html}</div>`;
  lines.push(ln(`<span class="index-lab-comment">// ${esc(l.text)}</span>`));
  if (s.tile) {
    lines.push(
      ln(
        `__shared__ float tile[TILE][<select name="width" aria-label="Tile row width" disabled><option value="32"${s.tile.width === 32 ? " selected" : ""}>TILE</option><option value="33"${s.tile.width === 33 ? " selected" : ""}>TILE + 1</option></select>];`,
      ),
    );
  }
  lines.push(ln(`int col = ${field("col", s.col, "col, the thread's column")};`));
  lines.push(ln(`int row = ${field("row", s.row, "row, the thread's row")};`));
  const ind = l.loopText ? 1 : 0;
  if (s.tile) {
    lines.push(ln(`<span class="index-lab-kw">${esc(l.loopText)}</span>`));
    lines.push(ln(`tile[${field("wr", s.tile.wr, "tile row written")}][${field("wc", s.tile.wc, "tile column written")}] = input[${field("load", s.load, "input index")}];`, 1));
    lines.push(diagramSlot("load"), diagramSlot("wr"));
    lines.push(ln(`__syncthreads();`));
    lines.push(ln(`<span class="index-lab-kw">${esc(l.loopText)}</span>`));
    lines.push(ln(`output[${field("store", s.store, "output index")}] = tile[${field("rr", s.tile.rr, "tile row read")}][${field("rc", s.tile.rc, "tile column read")}];`, 1));
    lines.push(diagramSlot("rr"), diagramSlot("store"));
  } else {
    if (l.loopText) lines.push(ln(`<span class="index-lab-kw">${esc(l.loopText)}</span>`));
    lines.push(ln(`output[${field("store", s.store, "output index")}] = input[${field("load", s.load, "input index")}];`, ind));
    lines.push(diagramSlot("load"), diagramSlot("store"));
  }
  return lines.join("");
}

// ---- One warp against sectors or banks -------------------------------------------

type Key = "wide" | "narrow";
const GEOM: Array<{ key: Key; w: number }> = [
  { key: "wide", w: 600 },
  { key: "narrow", w: 340 },
];
const H = 88;
const LANE_Y = 32;
const BOX_Y = 58;
const BOX_H = 16;

function laneX(w: number, lane: number): number {
  const left = 8;
  const right = 8;
  return left + ((w - left - right) * (lane + 0.5)) / LANES;
}

function lanesRow(w: number, key: Key, active: boolean[]): string {
  const out: string[] = [];
  for (let lane = 0; lane < LANES; lane++) {
    const x = laneX(w, lane);
    out.push(`<rect class="index-lab-lane${active[lane] ? "" : " index-lab-lane-off"}" x="${x - 2.5}" y="${LANE_Y - 5}" width="5" height="10" rx="1"/>`);
  }
  for (const lane of key === "wide" ? [0, 8, 16, 24, 31] : [0, 16, 31]) {
    out.push(`<text class="index-lab-lanelabel" x="${laneX(w, lane)}" y="${LANE_Y - 8}" text-anchor="middle">${lane}</text>`);
  }
  return out.join("");
}

/** Global: the warp's lanes and the distinct sectors they touch, in address order. */
export function globalSvg(key: Key, w: number, words: number[], title: string): string {
  const secs = sectors(words);
  const n = secs.length;
  const left = 8;
  const span = w - 16;
  // Adjacent sectors sit side by side; a jump in address leaves a gap.
  const gaps = secs.reduce((g, s, i) => g + (i && s !== secs[i - 1] + 1 ? 1 : 0), 0);
  const gapW = Math.min(6, (span * 0.25) / Math.max(1, gaps));
  const boxW = Math.min(span / 4, (span - gaps * gapW) / Math.max(1, n));
  const used = n * boxW + gaps * gapW;
  let x = left + (span - used) / 2;
  const pos = new Map<number, number>();
  const boxes: string[] = [];
  secs.forEach((s, i) => {
    if (i && s !== secs[i - 1] + 1) x += gapW;
    pos.set(s, x + boxW / 2);
    const lanesIn = words.filter((v) => Math.floor(v / 8) === s).length;
    boxes.push(`<rect class="index-lab-sector" x="${x + 0.5}" y="${BOX_Y}" width="${Math.max(1, boxW - 1)}" height="${BOX_H}" style="--fill:${(lanesIn / 8).toFixed(3)}"/>`);
    x += boxW;
  });
  const wires = words.map((v, lane) => `<line class="index-lab-wire" x1="${laneX(w, lane)}" y1="${LANE_Y + 5}" x2="${pos.get(Math.floor(v / 8))}" y2="${BOX_Y}"/>`);
  const used4 = (words.length * 4) / (n * 32);
  const label = `${n} sector${n === 1 ? "" : "s"}, ${Math.round(used4 * 100)}% of bytes used`;
  return `<svg class="index-lab-svg index-lab-svg-${key}" viewBox="0 0 ${w} ${H}" role="img" aria-label="${esc(`${title}: one warp's 32 lanes touch ${label}.`)}"><text class="index-lab-dtitle" x="4" y="11">${esc(title)}</text><text class="index-lab-dcount" x="${w - 4}" y="11" text-anchor="end">${label}</text>${wires.join("")}${lanesRow(w, key, words.map(() => true))}${boxes.join("")}<text class="index-lab-axis" x="${w / 2}" y="${H - 1}" text-anchor="middle">32-byte sectors, in address order</text></svg>`;
}

/** Shared: the warp's lanes and the bank each one hits, with the distinct words per bank. */
export function sharedSvg(key: Key, w: number, words: number[], title: string): string {
  const { perBank, wavefronts } = banks(words);
  const wires = words.map((v, lane) => `<line class="index-lab-wire" x1="${laneX(w, lane)}" y1="${LANE_Y + 5}" x2="${laneX(w, ((v % 32) + 32) % 32)}" y2="${BOX_Y}"/>`);
  const boxes = perBank.map((k, b) => {
    const x = laneX(w, b);
    const bw = (w - 16) / LANES;
    return `<rect class="index-lab-bank${k > 1 ? " index-lab-conflict" : k === 0 ? " index-lab-idle" : ""}" x="${x - bw / 2 + 0.5}" y="${BOX_Y}" width="${bw - 1}" height="${BOX_H}"/>${k > 1 && (key === "wide" || k >= 10) ? `<text class="index-lab-banknum" x="${x}" y="${BOX_Y + 12}" text-anchor="middle">${k}</text>` : ""}`;
  });
  const label = wavefronts <= 1 ? "no bank conflict, 1 wavefront" : `${wavefronts}-way conflict, ${wavefronts} wavefronts`;
  return `<svg class="index-lab-svg index-lab-svg-${key}" viewBox="0 0 ${w} ${H}" role="img" aria-label="${esc(`${title}: ${label}.`)}"><text class="index-lab-dtitle" x="4" y="11">${esc(title)}</text><text class="index-lab-dcount" x="${w - 4}" y="11" text-anchor="end">${label}</text>${wires.join("")}${lanesRow(w, key, words.map(() => true))}${boxes.join("")}<text class="index-lab-axis" x="${w / 2}" y="${H - 1}" text-anchor="middle">banks 0 to 31</text></svg>`;
}

/** The warp drawn under each line: warp 0 of block (1, 1), first loop iteration. */
export const DRAWN = { bx: 1, by: 1, w: 0 };

export function diagrams(st: State, c: Compiled | null): Record<string, string> {
  const out: Record<string, string> = {};
  const names = st.src.tile ? ["load", "wr", "rr", "store"] : ["load", "store"];
  const titles: Record<string, string> = { load: "global load, input[…]", store: "global store, output[…]", wr: "shared store, tile[…][…]", rr: "shared load, tile[…][…]" };
  if (!c) {
    for (const n of names) out[n] = `<p class="index-lab-dempty">Fix the expression to see this warp.</p>`;
    return out;
  }
  let a;
  try {
    a = warpAccess(c, st.preset.launch, N_COUNT, { ...DRAWN, j: st.preset.launch.loop(N_COUNT)[0] ?? 0 });
  } catch (e) {
    for (const n of names) out[n] = `<p class="index-lab-dempty">${esc(e instanceof Error ? e.message : String(e))}</p>`;
    return out;
  }
  for (const n of names) {
    const words = n === "load" ? a.load : n === "store" ? a.store : n === "wr" ? a.wr! : a.rr!;
    out[n] = GEOM.map((g) => (n === "load" || n === "store" ? globalSvg(g.key, g.w, words, titles[n]) : sharedSvg(g.key, g.w, words, titles[n]))).join("");
  }
  return out;
}

// ---- Costs of the launch -------------------------------------------------------------

const mb = (bytes: number): string => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : `${Math.round(bytes / 1e6)} MB`);
const per = (v: number): string => (Math.abs(v - Math.round(v)) < 0.005 ? String(Math.round(v)) : v.toFixed(2));

const REFS: Array<{ preset: Preset; costs: Costs }> = [];
function refs(): Array<{ preset: Preset; costs: Costs }> {
  if (!REFS.length) for (const p of PRESETS) REFS.push({ preset: p, costs: costs(compile(p.src).compiled!, p.launch, N_COUNT) });
  return REFS;
}

const sameCosts = (a: Costs, b: Costs): boolean => {
  const eq = (x: number, y: number) => Math.abs(x - y) < 1e-9;
  return eq(a.traffic, b.traffic) && eq(a.wr?.perRequest ?? 0, b.wr?.perRequest ?? 0) && eq(a.rr?.perRequest ?? 0, b.rr?.perRequest ?? 0) && eq(a.load.requests, b.load.requests);
};

export function readout(st: State, c: Compiled | null, result: Check | null): string {
  if (!c) return `<p class="index-lab-check" data-ok="0">The code does not parse; the counts wait for a valid expression.</p>`;
  let k: Costs;
  try {
    k = costs(c, st.preset.launch, N_COUNT);
  } catch (e) {
    return `<p class="index-lab-check" data-ok="0">${esc(e instanceof Error ? e.message : String(e))}</p>`;
  }
  const rows: string[] = [];
  const row = (name: string, unit: string, lc: { requests: number; perRequest: number; ideal: number }, bytes: string) =>
    `<tr><th scope="row">${name}</th><td${lc.perRequest > lc.ideal + 1e-9 ? ' data-bad="1"' : ""}>${per(lc.perRequest)} ${per(lc.perRequest) === "1" ? unit.slice(0, -1) : unit}</td><td>${lc.ideal}</td><td>${bytes}</td></tr>`;
  rows.push(row("global load", "sectors", k.load, mb(k.load.perRequest * k.load.requests * 32)));
  if (k.wr) rows.push(row("shared store", "wavefronts", k.wr, ""));
  if (k.rr) rows.push(row("shared load", "wavefronts", k.rr, ""));
  rows.push(row("global store", "sectors", k.store, mb(k.store.perRequest * k.store.requests * 32)));
  const table = `<table class="index-lab-table"><thead><tr><th scope="col">${k.load.requests.toLocaleString("en-US")} warp requests per line</th><th scope="col">per request</th><th scope="col">best</th><th scope="col">sector traffic</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
  const ok = result?.ok;
  const checkLine = result
    ? `<p class="index-lab-check" data-ok="${ok ? 1 : 0}">${ok ? `Transposes a ${N_CHECK} × ${N_CHECK} test matrix correctly.` : `Not a transpose on a ${N_CHECK} × ${N_CHECK} test matrix: ${esc(result.why)}.`}</p>`
    : "";
  const totals = `<p class="index-lab-total">Global sectors for an ${N_COUNT} × ${N_COUNT} matrix: <strong>${mb(k.traffic)}</strong>, ${(k.traffic / k.idealTraffic).toFixed(2)}× the ${mb(k.idealTraffic)} a transpose must move.</p>`;
  const refRows = refs()
    .map(({ preset, costs: rc }) => {
      const mine = ok === true && sameCosts(rc, k);
      const conf = rc.rr && rc.rr.perRequest > 1 ? `, ${per(rc.rr.perRequest)}-way` : "";
      return `<tr${mine ? ' data-mine="1"' : ""}><th scope="row">${preset.label}</th><td>${mb(rc.traffic)}${conf}</td><td>${preset.ms < 1 ? `${Math.round(preset.ms * 1000)} µs` : `${preset.ms.toFixed(2)} ms`}</td></tr>`;
    })
    .join("");
  const refTable = `<table class="index-lab-ref"><thead><tr><th scope="col">Course demo kernel</th><th scope="col">sector traffic (rules)</th><th scope="col">time (recorded)</th></tr></thead><tbody>${refRows}<tr><th scope="row">PyTorch <code>.contiguous()</code></th><td>–</td><td>${Math.round(PYTORCH_MS * 1000)} µs</td></tr></tbody></table>`;
  return `${checkLine}${table}${totals}${refTable}`;
}

export function errorsFor(r: CompileResult): string {
  const names: Record<Field, string> = { col: "col", row: "row", load: "input index", store: "output index", wr: "tile row written", wc: "tile column written", rr: "tile row read", rc: "tile column read" };
  const e = Object.entries(r.errors) as Array<[Field, string]>;
  return e.length ? e.map(([f, m]) => `${names[f]}: ${esc(m)}`).join("; ") : "";
}

export interface Props {
  preset?: string;
}

export function render(props: Props): string {
  const st = initialState(props.preset ?? "first");
  const r = compile(st.src);
  const c = r.ok ? r.compiled! : null;
  const d = diagrams(st, c);
  const result = c ? check(c, st.preset.launch, N_CHECK) : null;
  const options = PRESETS.map((p) => `<option value="${p.id}"${p.id === st.preset.id ? " selected" : ""}>${esc(p.label)}</option>`).join("");
  let codeHtml = code(st);
  for (const [name, html] of Object.entries(d)) codeHtml = codeHtml.replace(`data-part="d-${name}"></div>`, `data-part="d-${name}">${html}</div>`);
  return [
    `<figure class="index-lab" data-preset="${st.preset.id}">`,
    `<div class="index-lab-top"><label>Start from <select name="preset" disabled>${options}</select></label><span class="index-lab-hint">Edit any index expression.</span></div>`,
    `<form class="index-lab-code" data-part="code" autocomplete="off">${codeHtml}</form>`,
    `<p class="index-lab-error" data-part="error" aria-live="polite">${errorsFor(r)}</p>`,
    `<div class="index-lab-readout" data-part="readout" aria-live="polite">${readout(st, c, result)}</div>`,
    `<figcaption>Names: threadIdx, blockIdx, blockDim (.x, .y), N = ${N_COUNT}, TILE = 32, j, and row and col once defined; operators + - * / % with C integer division. Each diagram shows warp 0 of block (1, 1) on the loop's first pass; the table averages ${SAMPLE} sampled warp requests of the ${N_COUNT} × ${N_COUNT} launch under the CUDA sector and bank rules. Sector traffic is what the L1 requests from L2, which can exceed DRAM traffic when L2 merges partial sectors. Times are the course demo's measurements of the note's kernels; nothing here predicts a time.</figcaption>`,
    `</figure>`,
  ].join("");
}
