// Markup for the preemption-model figure. A timeline scenario draws the
// running task's sections (user space, kernel, spinlock held), its explicit
// preemption points and the ticks, then one row per preemption model showing
// how long the woken task waits; a slider moves the wakeup. The "measured"
// scenario plots wakeup latencies measured under PREEMPT_NONE against the
// model's prediction, one process_vm_readv iovec size at a time.

import { esc, num } from "../../shared/format";
import { DATA } from "./data";
import { MODELS, PRESETS, REASONS, outcome, type Kind, type Model, type Scenario } from "./model";

export interface Props {
  /** syscall | lazy | lock | measured */
  scenario?: string;
  caption?: string;
}

export interface State {
  scenario: string;
  wake: number;
  /** Index into DATA.sizes for the measured scenario. */
  size: number;
}

const LABEL: Record<Model, string> = { none: "none", voluntary: "voluntary", full: "full", lazy: "lazy", rt: "RT" };
const KIND: Record<Kind, string> = { user: "user space", kernel: "kernel", spin: "spinlock_t held", raw: "raw spinlock held" };

const W = 640;
const LEFT = 78;
const RIGHT = 12;
const ROW = 22;

export function stateFrom(props: Props): State {
  const scenario = props.scenario && (props.scenario in PRESETS || props.scenario === "measured") ? props.scenario : "syscall";
  const size = Math.max(0, DATA.sizes.findIndex((s) => s.batch === 4 << 20));
  return { scenario, wake: scenario in PRESETS ? PRESETS[scenario].wake : 0, size };
}

const us = (t: number): string => (t >= 1000 ? `${num(t / 1000, 2)} ms` : `${num(t, 0)} µs`);

export function scenarioOf(s: State): Scenario {
  const p = PRESETS[s.scenario];
  return { segments: p.segments, points: p.points, tick: p.tick, tick0: p.tick0, wake: s.wake, cls: p.cls };
}

export function chartHtml(s: State): string {
  const p = PRESETS[s.scenario];
  const sc = scenarioOf(s);
  const x = (t: number) => LEFT + ((W - LEFT - RIGHT) * t) / p.window;
  const top = 30;
  const hogY = top;
  const rows0 = top + ROW + 14;
  const H = rows0 + MODELS.length * ROW + 22;
  const parts: string[] = [];
  // the hog's sections
  for (const [a, b, k] of p.segments) {
    parts.push(`<rect class="pmt-seg pmt-${k}" x="${x(a).toFixed(1)}" y="${hogY}" width="${(x(b) - x(a)).toFixed(1)}" height="${ROW - 6}"><title>${esc(KIND[k])}</title></rect>`);
  }
  // explicit preemption points
  for (const [t, kind] of p.points) {
    if (kind === "cond") parts.push(`<path class="pmt-cond" d="M${x(t).toFixed(1)} ${hogY - 7} l-4 -6 h8 z"><title>cond_resched()</title></path>`);
    else parts.push(`<circle class="pmt-sleep" cx="${x(t).toFixed(1)}" cy="${hogY + ROW - 1}" r="2.6"><title>might_sleep()</title></circle>`);
  }
  // ticks
  for (let t = p.tick0 - Math.ceil(p.tick0 / p.tick) * p.tick; t <= p.window; t += p.tick) {
    if (t < 0) continue;
    parts.push(`<line class="pmt-tick" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${hogY - 2}" y2="${H - 18}"/><text class="pmt-ticklabel" x="${x(t).toFixed(1)}" y="${H - 6}">tick</text>`);
  }
  parts.push(`<text class="pmt-rowlabel" x="${LEFT - 8}" y="${hogY + ROW / 2}">running</text>`);
  // the wakeup
  parts.push(`<line class="pmt-wake" x1="${x(s.wake).toFixed(1)}" x2="${x(s.wake).toFixed(1)}" y1="${hogY - 16}" y2="${rows0 + MODELS.length * ROW - 4}"/>`);
  parts.push(`<text class="pmt-wakelabel" x="${Math.min(x(s.wake) + 4, W - 70).toFixed(1)}" y="10">${p.cls === "rt" ? "RT" : "fair"} task wakes</text>`);
  MODELS.forEach((m, i) => {
    const o = outcome(sc, m);
    const y = rows0 + i * ROW;
    parts.push(`<text class="pmt-rowlabel" x="${LEFT - 8}" y="${y + ROW / 2 - 2}">${LABEL[m]}</text>`);
    parts.push(`<line class="pmt-guide" x1="${LEFT}" x2="${W - RIGHT}" y1="${y + ROW / 2 - 2}" y2="${y + ROW / 2 - 2}"/>`);
    const w0 = x(s.wake), w1 = x(Math.min(o.at, p.window));
    const bar = (a: number, b: number, cls: string) => (b > a + 0.5 ? `<rect class="pmt-wait ${cls}" x="${a.toFixed(1)}" y="${y + 3}" width="${(b - a).toFixed(1)}" height="${ROW - 10}"/>` : "");
    if (o.flag === "L") {
      const mid = o.promoted === null ? w1 : x(o.promoted);
      parts.push(bar(w0, mid, "pmt-lazywait"), bar(mid, w1, ""));
    } else parts.push(bar(w0, w1, ""));
    parts.push(`<circle class="pmt-switch" cx="${w1.toFixed(1)}" cy="${y + ROW / 2 - 2}" r="4.2"><title>${esc(`${LABEL[m]}: switch after ${us(o.at - s.wake)}, ${REASONS[o.reason]}`)}</title></circle>`);
  });
  return `<svg class="pmt-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(p.title)}">${parts.join("")}</svg>`;
}

export function tableHtml(s: State): string {
  const sc = scenarioOf(s);
  const rows = MODELS.map((m) => {
    const o = outcome(sc, m);
    const flag = o.flag === "L" ? (o.promoted !== null ? `lazy flag, set to N by the tick at ${us(o.promoted)}` : "lazy flag") : "";
    return `<tr data-model="${m}"><td>${LABEL[m]}</td><td class="pmt-num">${us(o.at - s.wake)}</td><td>${esc(REASONS[o.reason])}${flag ? ` <span class="pmt-note">(${esc(flag)})</span>` : ""}</td></tr>`;
  });
  return `<table class="pmt-table"><thead><tr><th>Model</th><th>Wait</th><th>Where the switch happens</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

const legendHtml = (s: State): string => {
  const p = PRESETS[s.scenario];
  const kinds = [...new Set(p.segments.map(([, , k]) => k))];
  const pts = new Set(p.points.map(([, k]) => k));
  return [
    ...kinds.map((k) => `<span><i class="pmt-key pmt-${k}"></i>${esc(KIND[k])}</span>`),
    pts.has("cond") ? `<span><i class="pmt-key pmt-key-cond"></i>cond_resched()</span>` : "",
    pts.has("sleep") ? `<span><i class="pmt-key pmt-key-sleep"></i>might_sleep()</span>` : "",
    `<span><i class="pmt-key pmt-key-wait"></i>woken task waits</span>`,
    p.cls === "fair" ? `<span><i class="pmt-key pmt-key-lazy"></i>waits with only the lazy flag set</span>` : "",
  ].filter(Boolean).join("");
};

// measured scenario --------------------------------------------------------

const kib = (b: number): string => (b >= 1 << 20 ? `${b / (1 << 20)} MiB` : `${b / 1024} KiB`);

export function plotHtml(s: State): string {
  const d = DATA.sizes[s.size];
  const H = 250, L = 52, R = 14, T = 10, B = 36;
  const lx0 = Math.log10(DATA.grid[0]), lx1 = Math.log10(DATA.grid[DATA.grid.length - 1]);
  const ly0 = -4, ly1 = 0;
  const x = (v: number) => L + ((W - L - R) * (Math.log10(v) - lx0)) / (lx1 - lx0);
  const y = (f: number) => T + ((H - T - B) * (ly1 - Math.log10(Math.max(f, 1e-4)))) / (ly1 - ly0);
  const path = (ys: number[]) => {
    let out = "";
    ys.forEach((f, i) => {
      if (f <= 0) return;
      out += `${out ? "L" : "M"}${x(DATA.grid[i]).toFixed(1)} ${y(f).toFixed(1)}`;
    });
    return out;
  };
  const g: string[] = [];
  for (const v of [10, 100, 1000]) g.push(`<line class="pmt-grid" x1="${x(v)}" x2="${x(v)}" y1="${T}" y2="${H - B}"/><text class="pmt-axis" x="${x(v)}" y="${H - B + 14}" text-anchor="middle">${v >= 1000 ? "1 ms" : `${v} µs`}</text>`);
  for (const e of [0, -1, -2, -3, -4]) g.push(`<line class="pmt-grid" x1="${L}" x2="${W - R}" y1="${y(10 ** e)}" y2="${y(10 ** e)}"/><text class="pmt-axis" x="${L - 6}" y="${y(10 ** e) + 4}" text-anchor="end">${e === 0 ? "1" : `10${["", "⁻¹", "⁻²", "⁻³", "⁻⁴"][-e]}`}</text>`);
  g.push(`<text class="pmt-axis" x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">wakeup latency of the RT task</text>`);
  g.push(`<text class="pmt-axis" x="12" y="${(T + H - B) / 2}" text-anchor="middle" transform="rotate(-90 12 ${(T + H - B) / 2})">fraction later</text>`);
  g.push(`<line class="pmt-batch" x1="${x(d.batch_us)}" x2="${x(d.batch_us)}" y1="${T}" y2="${H - B}"/>`);
  g.push(`<path class="pmt-full" d="${path(DATA.full)}"/>`);
  g.push(`<path class="pmt-pred" d="${path(d.none)}"/>`);
  g.push(`<path class="pmt-meas" d="${path(d.measured)}"/>`);
  return `<svg class="pmt-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Wakeup latency distribution under PREEMPT_NONE">${g.join("")}</svg>`;
}

export function statsHtml(s: State): string {
  const d = DATA.sizes[s.size];
  const capped = d.size > d.batch ? ` The kernel pins and copies at most 4 MiB per batch, so a ${kib(d.size)} iovec behaves like a 4 MiB one.` : "";
  return `<p>Each ${kib(d.batch)} batch took ${num(d.batch_us, 0)} µs to pin and copy, with no preemption point inside the copy.${capped} Measured (${d.n.toLocaleString("en-US")} wakeups): median ${num(d.p50, 0)} µs, 99th percentile ${num(d.p99, 0)} µs. Model: median ${num(d.pred_p50, 0)} µs, 99th percentile ${num(d.pred_p99, 0)} µs.</p>`;
}

function measuredHtml(s: State, caption: string): string {
  const buttons = DATA.sizes.map((d, i) => `<button type="button" name="size${i}" class="pmt-size" aria-pressed="${i === s.size}" disabled>${kib(d.size)}</button>`).join("");
  return `<figure class="pmt pmt-measured" data-state="${esc(JSON.stringify(s))}">
<div class="pmt-controls"><span class="pmt-clabel">process_vm_readv() iovec size</span><div class="pmt-sizes">${buttons}</div></div>
<div class="pmt-legend"><span><i class="pmt-key pmt-key-meas"></i>measured, PREEMPT_NONE</span><span><i class="pmt-key pmt-key-pred"></i>model, none</span><span><i class="pmt-key pmt-key-full"></i>model, full and lazy (the 16 KiB measurement)</span><span><i class="pmt-key pmt-key-batch"></i>one batch's duration</span></div>
<div data-part="plot">${plotHtml(s)}</div>
<div class="pmt-stats" data-part="stats">${statsHtml(s)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

export function render(props: Props): string {
  const s = stateFrom(props);
  if (s.scenario === "measured") {
    return measuredHtml(s, props.caption ?? "Wakeup latency of a SCHED_FIFO task on a CPU where another task calls process_vm_readv() in a loop, Linux 6.18 with preempt=none. The model curves are simulations.");
  }
  const p = PRESETS[s.scenario];
  const caption = props.caption ?? `${p.title}. The rows are computed from the preemption rules of each model; the durations are illustrative.`;
  return `<figure class="pmt" data-state="${esc(JSON.stringify(s))}">
<div class="pmt-controls"><label class="pmt-slider"><span>Wakeup at <output name="wake">${us(s.wake)}</output></span><input type="range" name="wake" min="0" max="${p.window}" step="10" value="${s.wake}" disabled></label></div>
<div class="pmt-legend">${legendHtml(s)}</div>
<div data-part="chart">${chartHtml(s)}</div>
<div data-part="table">${tableHtml(s)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
