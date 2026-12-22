// Markup for the pipeline schedule figure, in two forms.
//
// mode="build": one row per device with its forward and backward operations
// on a time axis, and in each row the number of forwards the device runs
// before its first backward, which the reader changes. The simulation runs
// the resulting order and the table below scores it against GPipe and 1F1B.
//
// Otherwise a static comparison: for each schedule named, one row per device
// on a shared time axis, the idle time (the bubble) left blank, and below the
// rows the number of microbatches whose activations the first device holds.

import { esc, num } from "../../shared/format";
import { closedBubble, KINDS, presetWarmups, simulate, simulateWarmups, valid, type Deadlock, type Kind, type Result } from "./model";

export interface Props {
  mode?: string;
  schedules?: string;
  p?: number;
  m?: number;
  v?: number;
  caption?: string;
}

export interface State {
  kinds: Kind[];
  p: number;
  m: number;
  v: number;
}

export const LIMITS = { p: [1, 8], m: [1, 16], v: [2, 4] } as const;

const NAMES: Record<Kind, string> = { gpipe: "GPipe", "1f1b": "1F1B", interleaved: "Interleaved 1F1B" };

const clamp = (x: unknown, [lo, hi]: readonly [number, number], dflt: number) =>
  typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : dflt;

export function stateFrom(props: Props): State {
  const kinds = (props.schedules ?? "gpipe,1f1b,interleaved")
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is Kind => (KINDS as readonly string[]).includes(s));
  return {
    kinds: kinds.length ? kinds : ["gpipe", "1f1b"],
    p: clamp(props.p, LIMITS.p, 4),
    m: clamp(props.m, LIMITS.m, 8),
    v: clamp(props.v, LIMITS.v, 2),
  };
}

const pctText = (x: number) => `${num(x * 100, 1).replace(/\.0$/, "")}%`;

/** A fraction such as 3/8 in lowest terms. */
function frac(a: number, b: number): string {
  const g = (x: number, y: number): number => (y ? g(y, x % y) : x);
  const d = g(a, b) || 1;
  return b / d === 1 ? String(a / d) : `${a / d}/${b / d}`;
}

const fmtT = (t: number) => (Math.abs(t - Math.round(t)) < 1e-9 ? String(Math.round(t)) : num(t, 2).replace(/0$/, ""));

/** A result of one of the published schedules, as simulate returns it. */
type Named = Result & { kind: Kind };

export function results(s: State): (Named | { kind: Kind; invalid: true })[] {
  return s.kinds.map((k) => (valid(k, s.p, s.m) ? (simulate(k, s.p, s.m, s.v) as Named) : { kind: k, invalid: true as const }));
}

function summary(r: Named): string {
  const vv = r.kind === "interleaved" ? r.v : 1;
  const idle = r.makespan - r.ideal; // chunk units
  const closed = closedBubble(r.kind, r.p, r.m, vv);
  const form = r.kind === "interleaved" ? "(p − 1)/(m v)" : "(p − 1)/m";
  return `bubble ${frac(idle, r.ideal)} of busy time = ${pctText(r.bubble)} (closed form ${form} = ${pctText(closed)}); device 1 holds at most ${fmtT(r.peak[0])} microbatches`;
}

/** The chart for every schedule, on one time axis in whole-device forward passes. */
export function chartHtml(s: State): string {
  const rs = results(s);
  const sims = rs.filter((r): r is Named => !("invalid" in r));
  const horizon = Math.max(1, ...sims.map((r) => r.makespan / r.v));
  const held = Math.max(1, ...sims.map((r) => r.peak[0]));
  const pct = (t: number) => `${((t / horizon) * 100).toFixed(3)}%`;
  const blocks: string[] = [];
  for (const r of rs) {
    if ("invalid" in r) {
      blocks.push(
        `<div class="ps-block"><p class="ps-head"><strong>${NAMES[r.kind]}</strong>: Megatron-LM's interleaved schedule needs m to be a multiple of p; m = ${s.m} is not a multiple of p = ${s.p}.</p></div>`,
      );
      continue;
    }
    const rows: string[] = [];
    for (let i = 0; i < r.p; i++) {
      const segs = r.ops
        .filter((o) => o.device === i)
        .map((o) => {
          const a = o.start / r.v;
          const w = (o.end - o.start) / r.v;
          const label = w / horizon >= 0.028 ? String(o.mb + 1) : "";
          const stage = o.chunk * r.p + i + 1;
          const title = `${o.phase === "F" ? "Forward" : "Backward"} of microbatch ${o.mb + 1} on model stage ${stage}${r.v > 1 ? ` (chunk ${o.chunk + 1} of device ${i + 1})` : ""}, ${fmtT(a)} to ${fmtT(a + w)}`;
          return `<span class="ps-seg ps-${o.phase} ps-k${o.chunk}" style="left:${pct(a)};width:${pct(w)}" title="${esc(title)}">${label}</span>`;
        })
        .join("");
      rows.push(
        `<div class="ps-row"><span class="ps-name">Device ${i + 1}</span><div class="ps-track">${segs}</div><span class="ps-stat" title="peak microbatches in flight">${fmtT(r.peak[i])}</span></div>`,
      );
    }
    // Activations held on device 1, as a step chart scaled to the largest peak shown.
    const steps = r.inflight[0];
    const W = 1000;
    const H = 100;
    const x = (t: number) => ((t / r.v / horizon) * W).toFixed(1);
    const y = (c: number) => (H - (c / r.v / held) * (H - 6)).toFixed(1);
    let d = `M0 ${H}`;
    for (let k = 0; k < steps.length; k++) {
      const [t, c] = steps[k];
      const prev = k ? steps[k - 1][1] : 0;
      d += ` L${x(t)} ${y(prev)} L${x(t)} ${y(c)}`;
    }
    d += ` L${x(r.makespan)} ${y(0)} Z`;
    rows.push(
      `<div class="ps-row ps-held"><span class="ps-name">Held, device 1</span><div class="ps-track"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg></div><span class="ps-stat"></span></div>`,
    );
    blocks.push(
      `<div class="ps-block"><p class="ps-head"><strong>${NAMES[r.kind]}</strong>${r.kind === "interleaved" ? `, v = ${r.v}` : ""}: ${esc(summary(r))}.</p>${rows.join("")}</div>`,
    );
  }
  const step = [1, 2, 5, 10, 20, 50].find((st) => horizon / st <= 10) ?? 100;
  const ticks: string[] = [];
  for (let t = 0; t <= horizon + 1e-9; t += step) ticks.push(`<span style="left:${pct(t)}">${t}</span>`);
  blocks.push(`<div class="ps-row ps-axis"><span class="ps-name"></span><div class="ps-track">${ticks.join("")}</div><span class="ps-stat"></span></div>`);
  return blocks.join("");
}

export interface BuildState {
  p: number;
  m: number;
  /** Forwards each device runs before its first backward. */
  ks: number[];
}

export const buildState = (props: Props): BuildState => {
  const { p, m } = stateFrom(props);
  return { p, m, ks: presetWarmups("gpipe", p, m) };
};

/** Two microbatch numbers in the reader's terms, counting from 1. */
const opName = (phase: "F" | "B", mb: number) => `the ${phase === "F" ? "forward" : "backward"} of microbatch ${mb + 1}`;

/** The cycle of waits that stops every device, as sentences. */
export function deadlockText(d: Deadlock): string {
  const by = new Map(d.deadlock.map((x) => [x.device, x]));
  // Follow the waits from the first stuck device until one repeats; the repeat starts the cycle.
  const seen: number[] = [];
  let at = d.deadlock[0].device;
  while (!seen.includes(at) && by.has(at)) {
    seen.push(at);
    at = by.get(at)!.waitsFor.device;
  }
  const cycle = seen.slice(Math.max(0, seen.indexOf(at)));
  return (
    "Deadlock. " +
    cycle
      .map((i) => {
        const x = by.get(i)!;
        return `Device ${i + 1} is to run ${opName(x.next.phase, x.next.mb)} next and waits for ${opName(x.waitsFor.phase, x.waitsFor.mb)} on device ${x.waitsFor.device + 1}.`;
      })
      .join(" ")
  );
}

const peaks = (r: Result) => r.peak.map(fmtT).join(", ");

/** The lanes of the reader's order, its per-device controls, and the score table. */
export function buildHtml(b: BuildState, interactive: boolean): string {
  const { p, m, ks } = b;
  const gpipe = simulate("gpipe", p, m);
  const ff = simulate("1f1b", p, m);
  const r = simulateWarmups(p, m, ks);
  const dead = "deadlock" in r;
  const horizon = Math.max(ff.makespan, ...r.ops.map((o) => o.end));
  const pct = (t: number) => `${((t / horizon) * 100).toFixed(3)}%`;
  const dis = interactive ? "" : " disabled";
  const rows: string[] = [
    `<div class="ps-row ps-colhead"><span class="ps-name">Device</span><span></span><span class="ps-kh">Forwards before the first backward</span></div>`,
  ];
  for (let i = 0; i < p; i++) {
    const segs = r.ops
      .filter((o) => o.device === i)
      .map((o) => {
        const w = o.end - o.start;
        const label = w / horizon >= 0.028 ? String(o.mb + 1) : "";
        const title = `${o.phase === "F" ? "Forward" : "Backward"} of microbatch ${o.mb + 1}, ${fmtT(o.start)} to ${fmtT(o.end)}`;
        return `<span class="ps-seg ps-${o.phase}" style="left:${pct(o.start)};width:${pct(w)}" title="${esc(title)}">${label}</span>`;
      })
      .join("");
    const ghost = `<span class="ps-ghost" style="left:${pct(ff.makespan)}"></span>`;
    rows.push(
      `<div class="ps-row"><span class="ps-name">Device ${i + 1}</span><div class="ps-track">${segs}${ghost}</div><span class="ps-kctl" role="group" aria-label="Device ${i + 1}">` +
        `<button type="button" name="k-dec-${i}" aria-label="Device ${i + 1}: one forward fewer before its first backward"${ks[i] <= 1 || !interactive ? " disabled" : ""}>−</button>` +
        `<output name="k-${i}" aria-label="Device ${i + 1}: forwards before its first backward">${ks[i]}</output>` +
        `<button type="button" name="k-inc-${i}" aria-label="Device ${i + 1}: one forward more before its first backward"${ks[i] >= m || !interactive ? " disabled" : ""}>+</button></span></div>`,
    );
  }
  const step = [1, 2, 5, 10, 20, 50].find((st) => horizon / st <= 10) ?? 100;
  const ticks: string[] = [];
  for (let t = 0; t <= horizon + 1e-9; t += step) ticks.push(`<span style="left:${pct(t)}">${t}</span>`);
  rows.push(`<div class="ps-row ps-axis"><span class="ps-name"></span><div class="ps-track">${ticks.join("")}</div><span></span></div>`);
  const status = dead
    ? `<p class="ps-status ps-dead" role="status">${esc(deadlockText(r))}</p>`
    : `<p class="ps-status" role="status">This order ends at ${fmtT(r.makespan)} forward-pass times${
        r.makespan > ff.makespan ? `, ${fmtT(r.makespan - ff.makespan)} later than GPipe and 1F1B` : ", the same time as GPipe and 1F1B"
      }; its devices hold at most ${peaks(r)} microbatches.</p>`;
  const row = (name: string, res: Result | Deadlock, use: string) => {
    const cells =
      "deadlock" in res
        ? `<td colspan="3">deadlock</td>`
        : `<td>${fmtT(res.makespan)}</td><td>${frac(res.makespan - res.ideal, res.ideal)}</td><td>${peaks(res)}</td>`;
    return `<tr><th scope="row">${name}</th>${cells}<td>${use}</td></tr>`;
  };
  const useBtn = (k: "gpipe" | "1f1b") => `<button type="button" name="use-${k}" aria-label="Use ${k === "gpipe" ? "GPipe" : "1F1B"}'s order"${dis}>Use</button>`;
  const table = `<table class="ps-score"><thead><tr><th scope="col">Order</th><th scope="col">Makespan</th><th scope="col">Bubble</th><th scope="col">Peak in flight, devices 1 to ${p}</th><th scope="col"></th></tr></thead><tbody>${row(
    "GPipe",
    gpipe,
    useBtn("gpipe"),
  )}${row("1F1B", ff, useBtn("1f1b"))}${row("This order", r, "")}</tbody></table>`;
  return `<div class="ps-chart">${rows.join("")}</div>${status}${table}`;
}

export function render(props: Props): string {
  if (props.mode === "build") {
    const b = buildState(props);
    return `<figure class="psch ps-build" data-mode="build" data-state="${esc(JSON.stringify(b))}">
<div class="ps-legend" aria-hidden="true"><span class="ps-key ps-F"></span>forward <span class="ps-key ps-B"></span>backward (twice a forward) <span class="ps-key ps-gap"></span>idle <span class="ps-key ps-ghostkey"></span>end of GPipe and 1F1B. Numbers are microbatches.</div>
<div data-part="build">${buildHtml(b, false)}</div>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
  }
  const s = stateFrom(props);
  return `<figure class="psch">
<div class="ps-legend" aria-hidden="true"><span class="ps-key ps-F"></span>forward <span class="ps-key ps-B"></span>backward (twice a forward) <span class="ps-key ps-gap"></span>idle (bubble). Numbers are microbatches${s.kinds.includes("interleaved") ? "; lighter shades are a device's later chunks" : ""}. The right column is each device's peak count of microbatches in flight.</div>
<div class="ps-chart">${chartHtml(s)}</div>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
