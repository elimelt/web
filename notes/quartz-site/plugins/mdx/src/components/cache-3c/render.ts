// Markup for the cache 3C figure: a set-associative cache replaying the
// recorded trace of a 64 x 64 matrix transpose, with every block it holds and
// every miss classified. The client reuses these functions to redraw.

import { esc } from "../../shared/format";
import { describeBlock, geometry, matrixOf, OUTCOMES, run, split, trace, TRACE_NAMES, type Config, type Outcome, type Policy, type Sim, type StepResult, type Tally, type Trace } from "./model";

export const SIZES = [1024, 2048, 4096, 8192, 16384];
export const WAYS = [1, 2, 4, 8, 16, 0];
export const BLOCKS = [32, 64, 128];
export const POLICIES: Policy[] = ["lru", "fifo", "random"];
const POLICY_LABEL: Record<Policy, string> = { lru: "LRU", fifo: "FIFO", random: "Random" };
const OUTCOME_LABEL: Record<Outcome, string> = { hit: "hit", compulsory: "compulsory", capacity: "capacity", conflict: "conflict" };
export const TRACE_LABEL: Record<string, string> = { pitch64: "Rows 512 B apart", pitch65: "Padded to 520 B" };

export interface State {
  trace: string;
  cfg: Config;
  /** Accesses replayed so far, 1 to the trace length. */
  t: number;
}

export const DEFAULT: State = { trace: "pitch64", cfg: { size: 8192, ways: 4, block: 64, policy: "lru", seed: 1 }, t: 129 };

const nf = (v: number): string => v.toLocaleString("en-US");
const hex = (v: number): string => "0x" + v.toString(16);
const kib = (b: number): string => (b >= 1024 ? `${b / 1024} KiB` : `${b} B`);
const waysLabel = (w: number): string => (w === 0 ? "Full" : String(w));

export function grid(t: Trace, sim: Sim, last: StepResult | undefined): string {
  const { sets, ways } = sim.g;
  const bb = sim.cfg.block;
  const cur = last ? last.set * ways + last.way : -1;
  const out: string[] = [];
  for (let s = 0; s < sets; s++) {
    const cells: string[] = [];
    for (let w = 0; w < ways; w++) {
      const i = s * ways + w;
      const b = sim.blocks[i];
      const mtx = b < 0 ? "e" : matrixOf(t, b * bb) === 1 ? "d" : "s";
      const title = b < 0 ? `set ${s}, way ${w}: empty` : `set ${s}, way ${w}: ${describeBlock(t, b, bb)}`;
      const o = i === cur && last ? ` data-o="${last.outcome}"` : "";
      cells.push(`<span class="c3-line" data-m="${mtx}"${o} title="${esc(title)}"></span>`);
    }
    out.push(`<span class="c3-set${ways === 1 ? " c3-dm" : ""}">${cells.join("")}</span>`);
  }
  return out.join("");
}

export function geometryText(cfg: Config): string {
  const g = geometry(cfg);
  const assoc = g.sets === 1 ? "fully associative" : g.ways === 1 ? "direct-mapped" : `${g.ways}-way`;
  return `${kib(cfg.size)}, ${assoc}, ${cfg.block} B blocks: ${nf(g.sets)} set${g.sets === 1 ? "" : "s"} of ${g.ways}. An address splits into ${g.offsetBits} offset bits, ${g.indexBits} index bits and the rest as tag.`;
}

export function now(t: Trace, st: State, sim: Sim, last: StepResult | undefined): string {
  if (!last) return "";
  const a = t.accesses[st.t - 1];
  const s = split(a.addr, sim.g);
  const what = `${a.op ? "store to" : "load of"} ${describeBlock(t, Math.floor(a.addr / 8), 8)}`;
  const ev = last.evicted >= 0 ? `, evicting ${describeBlock(t, last.evicted, sim.cfg.block)}` : "";
  const verdict = last.outcome === "hit" ? "hit" : `${OUTCOME_LABEL[last.outcome]} miss${ev}`;
  return `<b>Access ${nf(st.t)} of ${nf(t.accesses.length)}</b>: ${esc(what)} at ${hex(a.addr)} (tag ${hex(s.tag)}, set ${s.set}, offset ${s.offset}): <span class="c3-verdict" data-o="${last.outcome}">${esc(verdict)}</span>.`;
}

function bar(label: string, tally: Tally): string {
  const segs = OUTCOMES.map((o) => {
    const v = tally[o];
    const pct = tally.accesses ? (100 * v) / tally.accesses : 0;
    return v ? `<span class="c3-seg" data-o="${o}" style="width:${pct.toFixed(3)}%"></span>` : "";
  }).join("");
  const nums = OUTCOMES.map((o) => `<span data-o="${o}"><i></i>${OUTCOME_LABEL[o]} ${nf(tally[o])}</span>`).join("");
  const misses = tally.accesses - tally.hit;
  const rate = tally.accesses ? ((100 * misses) / tally.accesses).toFixed(1) : "0.0";
  return `<div class="c3-bar"><div class="c3-bar-head"><span>${label}</span><span>${nf(misses)} misses in ${nf(tally.accesses)} accesses (${rate}%)</span></div><div class="c3-track">${segs}</div><div class="c3-nums">${nums}</div></div>`;
}

export function tallies(sofar: Tally, whole: Tally): string {
  return bar("So far", sofar) + bar("Whole trace", whole);
}

function select(name: string, label: string, options: [string, string][], value: string): string {
  const opts = options.map(([v, l]) => `<option value="${v}"${v === value ? " selected" : ""}>${l}</option>`).join("");
  return `<label class="c3-field"><span>${label}</span><select name="${name}" disabled>${opts}</select></label>`;
}

export function controls(st: State): string {
  const tr = TRACE_NAMES.map((n) => `<button type="button" name="trace" value="${n}" aria-pressed="${n === st.trace}" disabled>${esc(TRACE_LABEL[n] ?? n)}</button>`).join("");
  return [
    `<div class="c3-traces" role="group" aria-label="Matrix row pitch">${tr}</div>`,
    `<div class="c3-fields">`,
    select("size", "Size", SIZES.map((s) => [String(s), kib(s)]), String(st.cfg.size)),
    select("ways", "Ways", WAYS.map((w) => [String(w), waysLabel(w)]), String(st.cfg.ways)),
    select("block", "Block", BLOCKS.map((b) => [String(b), `${b} B`]), String(st.cfg.block)),
    select("policy", "Replacement", POLICIES.map((p) => [p, POLICY_LABEL[p]]), st.cfg.policy),
    `</div>`,
  ].join("");
}

export interface Props {
  trace?: string;
  size?: number;
  ways?: number;
  t?: number;
}

export function stateFromProps(p: Props): State {
  const name = p.trace && TRACE_NAMES.includes(p.trace) ? p.trace : DEFAULT.trace;
  const cfg = { ...DEFAULT.cfg };
  if (p.size && SIZES.includes(Number(p.size))) cfg.size = Number(p.size);
  if (p.ways !== undefined && WAYS.includes(Number(p.ways))) cfg.ways = Number(p.ways);
  const len = trace(name).accesses.length;
  const t = Math.min(len, Math.max(1, Number(p.t ?? DEFAULT.t)));
  return { trace: name, cfg, t };
}

export function render(props: Props): string {
  const st = stateFromProps(props);
  const tr = trace(st.trace);
  const { sim, last } = run(tr.accesses, st.cfg, st.t);
  const whole = run(tr.accesses, st.cfg).sim.tally;
  const len = tr.accesses.length;
  return [
    `<figure class="c3" data-trace="${st.trace}" data-size="${st.cfg.size}" data-ways="${st.cfg.ways}" data-t="${st.t}">`,
    `<div class="c3-controls">${controls(st)}</div>`,
    `<p class="c3-geom" data-part="geom">${esc(geometryText(st.cfg))}</p>`,
    `<div class="c3-grid" data-part="grid" aria-label="Cache contents: one square per block, grouped by set">${grid(tr, sim, last)}</div>`,
    `<div class="c3-key"><span data-m="s"><i></i>src block</span><span data-m="d"><i></i>dst block</span><span data-m="e"><i></i>empty</span><span class="c3-key-cur"><i></i>last access</span></div>`,
    `<p class="c3-now" data-part="now" aria-live="polite">${now(tr, st, sim, last)}</p>`,
    `<div class="c3-scrub">`,
    `<button type="button" name="play" disabled>Play</button>`,
    `<button type="button" name="step" disabled>Step</button>`,
    `<button type="button" name="column" disabled>Next column</button>`,
    `<label class="c3-slider"><span>Access <output name="t-out">${nf(st.t)}</output></span><input type="range" name="t" min="1" max="${len}" step="1" value="${st.t}" disabled aria-label="Access number"></label>`,
    `</div>`,
    `<div class="c3-tally" data-part="tally">${tallies(sim.tally, whole)}</div>`,
    `<figcaption>The data-cache accesses of <code>dst[j][i] = src[i][j]</code> over 64 x 64 doubles, recorded with Valgrind's lackey tool from <code>transpose.c</code> compiled with gcc -O2: 8,192 accesses, alternating a load from a column of <code>src</code> and a store along a row of <code>dst</code>. The simulated cache is write-allocate. A miss is compulsory on the first touch of a block, capacity if a fully associative LRU cache of the same size would also miss, and conflict otherwise.</figcaption>`,
    `</figure>`,
  ].join("");
}
