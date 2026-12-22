// Markup for the ACK clock ladder. The build renders the default run (a
// 10-segment window, every segment ACKed, nothing held) computed by the same
// simulation the browser runs, with the controls disabled; the client
// redraws the ladder and the readout from these functions after every change.

import { esc } from "../../shared/format";
import { HORIZON, queueSteps, readout, simulate, TX_SEG_BN, type Config, type Trace } from "./model";

export const W = 640;
export const LEFT = 66;
export const RIGHT = 10;
export const Y = { axis: 14, s: 34, r: 92, d: 200, qTop: 226, qBottom: 276 };
export const H = 296;
export const WINDOWS = [10, 20, 40];

export const xOf = (t: number) => LEFT + (t / HORIZON) * (W - LEFT - RIGHT);
const f = (x: number) => x.toFixed(1);

export interface State {
  config: Config;
  /** ACK number holding the tab stop among the ACK lines. */
  focus: number;
}

export const initialState = (): State => ({ config: { window: 10, delayed: false, hold: null }, focus: 1 });

/** A line from (t1, y1) to (t2, y2), cut at the horizon; empty if it starts past it. */
function line(cls: string, t1: number, y1: number, t2: number, y2: number, extra = ""): string {
  if (t1 > HORIZON) return "";
  let tEnd = t2;
  let yEnd = y2;
  if (t2 > HORIZON) {
    yEnd = y1 + ((y2 - y1) * (HORIZON - t1)) / (t2 - t1);
    tEnd = HORIZON;
  }
  return `<line class="${cls}" x1="${f(xOf(t1))}" y1="${f(y1)}" x2="${f(xOf(tEnd))}" y2="${f(yEnd)}"${extra}/>`;
}

function axis(): string {
  const out: string[] = [];
  for (let t = 0; t <= HORIZON; t += 10) {
    const x = f(xOf(t));
    out.push(`<line class="ack-clock-ladder-grid" x1="${x}" x2="${x}" y1="${Y.s - 6}" y2="${Y.qBottom}"/>`);
    if (t % 20 === 0) out.push(`<text class="ack-clock-ladder-tick" x="${x}" y="${Y.axis}" text-anchor="middle">${t === 120 ? "120 ms" : t}</text>`);
  }
  for (const [y, name] of [
    [Y.s, "sender"],
    [Y.r, "router"],
    [Y.d, "receiver"],
  ] as [number, string][]) {
    out.push(`<line class="ack-clock-ladder-host" x1="${LEFT}" x2="${W - RIGHT}" y1="${y}" y2="${y}"/>`);
    out.push(`<text class="ack-clock-ladder-name" x="${LEFT - 6}" y="${y + 4}" text-anchor="end">${name}</text>`);
  }
  out.push(`<text class="ack-clock-ladder-name" x="${LEFT - 6}" y="${(Y.qTop + Y.qBottom) / 2 + 4}" text-anchor="end">queue</text>`);
  return out.join("");
}

function queue(trace: Trace): string {
  const steps = queueSteps(trace);
  const max = Math.max(10, ...steps.map((s) => s[1]));
  const yOf = (n: number) => Y.qBottom - (n / max) * (Y.qBottom - Y.qTop);
  let d = `M${f(xOf(0))},${f(Y.qBottom)}`;
  for (let i = 0; i < steps.length; i++) {
    const [t, n] = steps[i];
    if (t > HORIZON) break;
    d += ` H${f(xOf(t))} V${f(yOf(n))}`;
  }
  d += ` H${f(xOf(HORIZON))} V${f(Y.qBottom)} Z`;
  return (
    `<line class="ack-clock-ladder-host" x1="${LEFT}" x2="${W - RIGHT}" y1="${Y.qBottom}" y2="${Y.qBottom}"/>` +
    `<path class="ack-clock-ladder-q" d="${d}"/>` +
    `<text class="ack-clock-ladder-tick" x="${LEFT + 3}" y="${Y.qTop + 2}">${max}</text>`
  );
}

export function ackLabel(trace: Trace, n: number): string {
  const a = trace.acks.find((x) => x.n === n)!;
  return `ACK ${n}, leaves the receiver at ${a.sent.toFixed(1)} ms${a.held ? `, held at the router until ${a.released.toFixed(1)} ms` : ""}. Enter holds or releases it; arrow keys move between ACKs.`;
}

export function svg(s: State, trace: Trace): string {
  const out: string[] = [`<svg class="ack-clock-ladder-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Time-space diagram of segments and ACKs between sender, router and receiver">`, axis(), queue(trace)];
  for (const seg of trace.segs) {
    out.push(line("ack-clock-ladder-seg", seg.sendStart, Y.s, seg.atRouter, Y.r));
    if (seg.depStart) out.push(line("ack-clock-ladder-seg", seg.depStart, Y.r, seg.atRecv, Y.d));
  }
  const focus = trace.acks.some((a) => a.n === s.focus) ? s.focus : trace.acks[0]?.n;
  for (const a of trace.acks) {
    if (a.sent > HORIZON) continue;
    const cls = `ack-clock-ladder-ack${a.held ? " ack-clock-ladder-held" : ""}`;
    out.push(
      `<g class="${cls}" data-n="${a.n}" tabindex="${a.n === focus ? 0 : -1}" role="button" aria-pressed="${a.held}" aria-label="${esc(ackLabel(trace, a.n))}">`,
      line("ack-clock-ladder-hit", a.sent, Y.d, a.atRouter, Y.r),
      line("ack-clock-ladder-ackline", a.sent, Y.d, a.atRouter, Y.r),
      `</g>`,
    );
    if (a.released) {
      if (a.held) out.push(line("ack-clock-ladder-wait", a.atRouter, Y.r + 5, a.released, Y.r + 5));
      out.push(line(`ack-clock-ladder-ackback${a.held ? " ack-clock-ladder-heldback" : ""}`, a.released, Y.r, a.atSender, Y.s));
    }
  }
  const held = trace.acks.filter((a) => a.held);
  if (held.length && held[held.length - 1].released) {
    const x = xOf(held[held.length - 1].released);
    out.push(`<rect class="ack-clock-ladder-box" x="${f(x - 7)}" y="${Y.r - 7}" width="14" height="14" rx="2"/>`);
  }
  out.push(`</svg>`);
  return out.join("");
}

const ms = (x: number) => `${x.toFixed(1)} ms`;

export function report(trace: Trace): string[] {
  const r = readout(trace);
  const lines = [
    `After the first window, segments reach the receiver ${r.spacing.toFixed(2)} ms apart, the bottleneck's packet time of ${TX_SEG_BN.toFixed(1)} ms.`,
    `Average rate min(W/RTT, C) = ${r.predicted.toFixed(1)} Mb/s; the router holds ${r.mean.toFixed(1)} segments on average over the last 50 ms (peak ${r.peak} after the first round trip).`,
  ];
  if (r.burst) {
    lines.push(
      `${r.burst.acks} held ACK${r.burst.acks > 1 ? "s" : ""} released at ${ms(r.burst.at)}: the sender sent ${r.burst.segments} segment${r.burst.segments > 1 ? "s" : ""} ${(r.burst.gap * 1000).toFixed(0)} µs apart at its own link rate, and the router held ${r.burst.peak} when the burst had arrived.`,
    );
  }
  return lines;
}

export const reportHtml = (trace: Trace) => `<ul class="ack-clock-ladder-report">${report(trace).map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`;

export const STATUS = "Click an ACK on its way back (receiver to router) to hold it at the router; click a later ACK to hold the run between them. Held ACKs are released together when the last of them arrives.";

export function render(): string {
  const s = initialState();
  const trace = simulate(s.config);
  const options = WINDOWS.map((w) => `<option value="${w}"${w === s.config.window ? " selected" : ""}>${w}</option>`).join("");
  return [
    `<figure class="ack-clock-ladder">`,
    `<div class="ack-clock-ladder-controls">`,
    `<label>Window <select name="window" disabled>${options}</select> segments</label>`,
    `<label><input type="checkbox" name="delayed" disabled> Delayed ACKs (every second segment)</label>`,
    `<button type="button" name="clear" disabled>Release held ACKs</button>`,
    `</div>`,
    `<div class="ack-clock-ladder-scroll" data-part="plot">${svg(s, trace)}</div>`,
    `<p class="ack-clock-ladder-status" data-part="status" aria-live="polite">${esc(STATUS)}</p>`,
    `<div data-part="report">${reportHtml(trace)}</div>`,
    `<figcaption>Discrete-event simulation of the worked example: a 1 Gb/s access link, a 10 Mb/s bottleneck at the router, 40 ms round-trip propagation, 1500-byte segments, a fixed window and no loss. Blue lines are segments, orange lines ACKs; the strip at the bottom is the number of segments at the router.</figcaption>`,
    `</figure>`,
  ].join("");
}
