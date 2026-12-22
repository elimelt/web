// Markup for the LLM batch timeline, a static figure computed at build time.
// Each copy replays the same ten requests from the Azure conversation trace
// under every policy its preset names and stacks one timeline per policy on a
// shared time axis: per request, when it waited, when its prompt was
// prefilled and when it decoded, with the GPU's iterations on the top row.
// A table below compares the policies.

import { esc, num } from "../../shared/format";
import { POLICIES, SLICE, percentile, simulate, type Iteration, type Policy, type Result } from "./model";

export interface Props {
  /** "static", "chunked" or "sjf" */
  preset?: string;
  caption?: string;
}

export interface State {
  policies: Policy[];
  maxSeqs: number;
  chunk: number;
  horizon: number;
}

const NAMES: Record<Policy, string> = {
  static: "Static batching",
  fcfs: "Continuous (FCFS)",
  sjf: "Continuous (SJF)",
  mixed: "Continuous (mixed)",
  chunked: "Chunked prefill",
};

const PRESETS: Record<string, { policies: Policy[]; maxSeqs: number }> = {
  static: { policies: ["static", "fcfs"], maxSeqs: 64 },
  chunked: { policies: ["fcfs", "mixed", "chunked"], maxSeqs: 64 },
  sjf: { policies: ["fcfs", "sjf"], maxSeqs: 4 },
};

export function stateFrom(props: Props): State {
  const p = PRESETS[props.preset ?? ""] ?? PRESETS.static;
  const s: State = { policies: p.policies.filter((x) => POLICIES.includes(x)), maxSeqs: p.maxSeqs, chunk: 512, horizon: 1 };
  for (const pol of s.policies) s.horizon = Math.max(s.horizon, ...run(s, pol).finish);
  s.horizon = Math.ceil(s.horizon);
  return s;
}

export function run(s: State, policy: Policy): Result {
  return simulate(SLICE, policy, { maxSeqs: s.maxSeqs, chunk: s.chunk });
}

export interface Stats {
  meanTtft: number;
  maxTtft: number;
  stall: number;
  end: number;
}

export function stats(r: Result): Stats {
  const ttft = r.first.map((f, i) => f - SLICE[i].arrival);
  return {
    meanTtft: ttft.reduce((a, b) => a + b, 0) / ttft.length,
    maxTtft: percentile(ttft, 1),
    stall: r.gaps.length ? Math.max(...r.gaps) : 0,
    end: Math.max(...r.finish),
  };
}

type Seg = { start: number; end: number; kind: "wait" | "prefill" | "decode" | "held" };

/** One request's pieces: waiting, prefill and decode spans (adjacent iterations merged). */
export function segments(r: Result, i: number): Seg[] {
  const out: Seg[] = [];
  const add = (start: number, end: number, kind: Seg["kind"]) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind && Math.abs(last.end - start) < 1e-9) last.end = end;
    else out.push({ start, end, kind });
  };
  let started = false;
  for (const it of r.iterations) {
    const pf = it.prefill.some(([j]) => j === i);
    const dec = it.decode.includes(i);
    if (!pf && !dec) continue;
    if (!started) {
      if (it.start > SLICE[i].arrival + 1e-9) add(SLICE[i].arrival, it.start, "wait");
      started = true;
    }
    add(it.start, it.end, pf ? "prefill" : "decode");
  }
  if (!Number.isNaN(r.release[i]) && r.release[i] > r.finish[i] + 1e-9) add(r.finish[i], r.release[i], "held");
  return out;
}

export interface Block {
  start: number;
  end: number;
  kind: Iteration["kind"];
  count: number;
  tokens: number;
  decodes: number;
}

/** Iterations shorter than this merge with their neighbours of the same kind on the GPU row. */
export const SHORT = 0.08;

/** The GPU row's blocks: each long iteration alone, runs of short ones of one kind merged. */
export function gpuBlocks(r: Result): Block[] {
  const out: Block[] = [];
  for (const it of r.iterations) {
    const short = it.end - it.start < SHORT;
    const last = out[out.length - 1];
    const tokens = it.prefill.reduce((a, [, c]) => a + c, 0);
    if (short && last && last.kind === it.kind && last.end - last.start < SHORT * last.count + 1e-9 && Math.abs(last.end - it.start) < 1e-9) {
      last.end = it.end;
      last.count += 1;
      last.tokens += tokens;
      last.decodes += it.decode.length;
    } else out.push({ start: it.start, end: it.end, kind: it.kind, count: 1, tokens, decodes: it.decode.length });
  }
  return out;
}

const secs = (v: number): string => `${num(v, v < 10 ? 2 : 1)} s`;

/** One policy's timeline: the GPU row, a row per request and the time axis. */
export function chartHtml(s: State, policy: Policy): string {
  const r = run(s, policy);
  const pct = (t: number) => `${((t / s.horizon) * 100).toFixed(3)}%`;
  const rows: string[] = [];
  const iters = gpuBlocks(r)
    .map((b, k) => {
      const ms = num((b.end - b.start) * 1000, 0);
      const title = b.count > 1 ? `${b.count} ${b.kind} iterations, ${ms} ms` : `${b.kind} iteration, ${ms} ms: ${b.tokens} prompt tokens, ${b.decodes} decodes`;
      return `<span class="lbt-it lbt-${b.kind}${k % 2 ? " lbt-odd" : ""}" style="left:${pct(b.start)};width:${pct(b.end - b.start)}" title="${esc(title)}"></span>`;
    })
    .join("");
  rows.push(`<div class="lbt-row lbt-gpu"><span class="lbt-name">GPU</span><div class="lbt-track">${iters}</div><span class="lbt-stat">TTFT</span></div>`);
  SLICE.forEach((q, i) => {
    const segs = segments(r, i)
      .map((g) => {
        const title = `${g.kind === "held" ? "slot held after finishing" : g.kind} ${num(g.start, 2)} to ${num(g.end, 2)} s`;
        return `<span class="lbt-seg lbt-${g.kind}" style="left:${pct(g.start)};width:${pct(g.end - g.start)}" title="${esc(title)}"></span>`;
      })
      .join("");
    const arrive = `<span class="lbt-arrive" style="left:${pct(q.arrival)}"></span>`;
    const first = `<span class="lbt-first" style="left:${pct(r.first[i])}" title="first token at ${num(r.first[i], 2)} s"></span>`;
    const name = `<span class="lbt-name" title="${q.prompt} prompt tokens, ${q.output} output tokens">${q.prompt.toLocaleString("en-US")}<small> / ${q.output}</small></span>`;
    rows.push(`<div class="lbt-row">${name}<div class="lbt-track">${segs}${arrive}${first}</div><span class="lbt-stat">${secs(r.first[i] - q.arrival)}</span></div>`);
  });
  const step = s.horizon <= 6 ? 1 : s.horizon <= 15 ? 2 : 5;
  const ticks: string[] = [];
  for (let t = 0; t <= s.horizon + 1e-9; t += step) ticks.push(`<span style="left:${pct(t)}">${t}</span>`);
  rows.push(`<div class="lbt-row lbt-axis"><span class="lbt-name">tokens in / out</span><div class="lbt-track">${ticks.join("")}</div><span class="lbt-stat">s</span></div>`);
  const st = stats(r);
  const head = `<div class="lbt-head"><b>${esc(NAMES[policy])}</b> <span>longest stall ${num(st.stall * 1000, 0)} ms, all done at ${secs(st.end)}</span></div>`;
  const label = `${NAMES[policy]}: GPU iterations and, for each of the ${SLICE.length} requests, its wait, prefill and decode over time. Mean time to first token ${secs(st.meanTtft)}, worst ${secs(st.maxTtft)}.`;
  return `<section class="lbt-policy" aria-label="${esc(label)}">${head}<div class="lbt-chart">${rows.join("")}</div></section>`;
}

export function tableHtml(s: State): string {
  const body = s.policies
    .map((p) => {
      const st = stats(run(s, p));
      return `<tr><th scope="row">${esc(NAMES[p])}</th><td>${secs(st.meanTtft)}</td><td>${secs(st.maxTtft)}</td><td>${num(st.stall * 1000, 0)} ms</td><td>${secs(st.end)}</td></tr>`;
    })
    .join("");
  return `<table class="lbt-table"><thead><tr><th></th><th>Mean TTFT</th><th>Worst TTFT</th><th>Longest stall</th><th>All done</th></tr></thead><tbody>${body}</tbody></table>`;
}

const LEGEND = `<div class="lbt-legend"><span><i class="lbt-wait"></i>waiting</span><span><i class="lbt-prefill"></i>prefill</span><span><i class="lbt-decode"></i>decode</span><span><i class="lbt-mixed"></i>mixed iteration</span><span><i class="lbt-held"></i>slot held, finished</span></div>`;

export function render(props: Props): string {
  const s = stateFrom(props);
  const note = s.maxSeqs < 64 ? `<p class="lbt-note">Batch limit ${s.maxSeqs} requests.</p>` : "";
  return `<figure class="lbt">
${LEGEND}${note}
${s.policies.map((p) => chartHtml(s, p)).join("\n")}
<div class="lbt-summary">${tableHtml(s)}</div>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
