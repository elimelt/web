// Markup for the http-waterfall figure. The build draws the three waterfalls
// (HTTP/1.0, HTTP/1.1, HTTP/2) for the starting path from recorded page loads;
// the client redraws them from the same functions when the reader picks a
// round trip, a link rate, a connection limit, or the model.

import dataJson from "../../../../../../content/systems/networks/5-application/http-experiments/waterfalls.json";
import { esc, num } from "../../shared/format";
import { simulate, type Proto, type Rec } from "./model";

interface Run {
  plt: [number, number, number]; // median, min, max over the runs, ms
  runs: number;
  conns: number;
  recs: number[][]; // [obj, conn, queued, open, connected, req, first, end], -1 for none
}

const data = dataJson as unknown as { objects: number; size: number; paths: Record<string, Record<string, Run>> };

export const RTTS = [10, 50, 100];
export const RATES = [10, 100];
export const KS = [1, 6];
export const OBJECTS = data.objects;
export const SIZE = data.size;

export type Src = "measured" | "model";

export interface State {
  src: Src;
  rtt: number;
  rate: number;
  k: number;
  n: number; // objects in the model
}

export interface Panel {
  proto: Proto;
  k: number;
  recs: Rec[];
  plt: number;
  conns: number;
  spread: [number, number] | null; // min and max over the measured runs
}

/** The recorded median run for a path and mode, or null if it was not measured. */
export function measuredRun(rtt: number, rate: number, proto: Proto, k: number): Run | null {
  return data.paths[`${rtt}-${rate}`]?.[`${proto}-${proto === "h2" ? 1 : k}`] ?? null;
}

function toRec(a: number[]): Rec {
  const v = (x: number) => (x < 0 ? null : x);
  return { obj: a[0], conn: a[1], queued: a[2], open: v(a[3]), connected: v(a[4]), req: a[5], first: a[6], end: a[7] };
}

const PROTOS: Proto[] = ["h10", "h11", "h2"];

export function panels(s: State): Panel[] {
  return PROTOS.map((proto) => {
    const k = proto === "h2" ? 1 : s.k;
    if (s.src === "measured") {
      const run = measuredRun(s.rtt, s.rate, proto, k);
      if (run) {
        return { proto, k, recs: run.recs.map(toRec), plt: run.plt[0], conns: run.conns, spread: [run.plt[1], run.plt[2]] };
      }
    }
    const m = simulate(proto, k, { rttMs: s.rtt, rateMbit: s.rate }, { objects: s.src === "model" ? s.n : OBJECTS, size: SIZE });
    return { proto, k, recs: m.recs, plt: m.plt, conns: m.conns, spread: null };
  });
}

/** Milliseconds as a tick or readout label. */
export function msLabel(ms: number, digits?: number): string {
  if (ms >= 1000) return `${num(ms / 1000, digits ?? (ms >= 10000 ? 1 : 2))} s`;
  return `${num(ms, digits ?? 0)} ms`;
}

/** A tick step of 1, 2 or 5 times a power of ten giving at most `count` ticks. */
export function tickStep(max: number, count = 6): number {
  const raw = max / count;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

/** A tick label: seconds once the axis passes 1 s, with as many decimals as the step needs. */
export function tickLabel(t: number, step: number, tmax: number): string {
  if (t === 0) return "0";
  if (tmax < 1000) return `${num(t, 0)} ms`;
  const digits = Math.max(0, -Math.floor(Math.log10(step / 1000) + 1e-9));
  return `${num(t / 1000, digits)} s`;
}

export function title(p: Panel): string {
  if (p.proto === "h2") return "HTTP/2, one connection, all requests at once";
  const conns = `${p.conns} connection${p.conns === 1 ? "" : "s"} opened`;
  if (p.proto === "h10") return `HTTP/1.0, ${p.k} at a time, ${conns}`;
  return `HTTP/1.1 persistent, ${p.k} connection${p.k === 1 ? "" : "s"}`;
}

export const W = 640;
const X0 = 8;
const X1 = W - 10;
const TITLE = 24; // title row above each plot
const PH = 84; // plot height of each panel
const GAP = 12;
const AXIS = 30;
export const H = 3 * (TITLE + PH + GAP) + AXIS;
const f1 = (v: number) => v.toFixed(1);

export function chart(s: State): string {
  const ps = panels(s);
  const tmax = Math.max(...ps.map((p) => p.plt)) * 1.03;
  const sx = (t: number) => X0 + (t / tmax) * (X1 - X0);
  const out: string[] = [];
  const step = tickStep(tmax);
  const plotBottom = 3 * (TITLE + PH + GAP) - GAP;
  const ticks: string[] = [];
  for (let i = 0; i * step <= tmax; i++) {
    const t = i * step;
    const x = f1(sx(t));
    ticks.push(x);
    const anchor = t === 0 ? "start" : +x > X1 - 30 ? "end" : "middle";
    out.push(`<text class="hw-tick" x="${x}" y="${plotBottom + 18}" text-anchor="${anchor}">${tickLabel(t, step, tmax)}</text>`);
  }
  ps.forEach((p, i) => {
    const top = i * (TITLE + PH + GAP);
    const y0 = top + TITLE;
    out.push(`<text class="hw-title" x="${X0}" y="${top + 16}">${esc(title(p))}</text>`);
    out.push(`<text class="hw-plt-label" x="${X1}" y="${top + 16}" text-anchor="end">${esc(msLabel(p.plt))}</text>`);
    out.push(`<rect class="hw-bg" x="${X0}" y="${y0}" width="${X1 - X0}" height="${PH}"/>`);
    for (const x of ticks) out.push(`<line class="hw-grid" x1="${x}" x2="${x}" y1="${y0}" y2="${y0 + PH}"/>`);
    const rows = p.recs.length;
    const rh = PH / rows;
    const bh = Math.max(1, rh * 0.72);
    const seg = (cls: string, a: number, b: number, y: number) =>
      b > a ? `<rect class="${cls}" x="${f1(sx(a))}" y="${f1(y)}" width="${Math.max(0.6, sx(b) - sx(a)).toFixed(2)}" height="${bh.toFixed(2)}"/>` : "";
    const g: string[] = [];
    p.recs.forEach((r, j) => {
      const y = y0 + j * rh + (rh - bh) / 2;
      const start = r.open ?? r.req;
      // Thin rows (a large model page) leave out the queued lines, which would fill the panel.
      if (start > r.queued && rh >= 1.5) g.push(`<line class="hw-q" x1="${f1(sx(r.queued))}" x2="${f1(sx(start))}" y1="${f1(y + bh / 2)}" y2="${f1(y + bh / 2)}"/>`);
      if (r.open !== null && r.connected !== null) g.push(seg("hw-c", r.open, r.connected, y));
      g.push(seg("hw-w", r.req, r.first, y));
      g.push(seg("hw-r", r.first, r.end, y));
    });
    out.push(`<g>${g.join("")}</g>`);
    const x = f1(sx(p.plt));
    out.push(`<line class="hw-plt" x1="${x}" x2="${x}" y1="${y0}" y2="${y0 + PH}"/>`);
  });
  const summary = ps.map((p) => `${title(p)}: ${msLabel(p.plt)}`).join("; ");
  return `<svg viewBox="0 0 ${W} ${H}" class="hw-chart" role="img" aria-label="${esc(
    `Waterfalls of one page load, one row per response, at ${s.rtt} ms round trip and ${s.rate} Mbit/s (${s.src}). ${summary}.`,
  )}">${out.join("")}</svg>`;
}

const NAMES: Record<Proto, string> = { h10: "HTTP/1.0", h11: "HTTP/1.1", h2: "HTTP/2" };

export function readout(s: State): string {
  const n = s.src === "model" ? s.n : OBJECTS;
  const bytes = (n + 1) * SIZE;
  const floor = (bytes * 8) / (s.rate * 1e3);
  const head = `${n} objects of ${SIZE / 1024} KiB after a ${SIZE / 1024} KiB HTML document, ${s.rtt} ms round trip, ${s.rate} Mbit/s; the bytes alone take ${msLabel(floor)} on the link.`;
  const model = PROTOS.map((proto) => simulate(proto, proto === "h2" ? 1 : s.k, { rttMs: s.rtt, rateMbit: s.rate }, { objects: n, size: SIZE }));
  const modelList = PROTOS.map((proto, i) => `${NAMES[proto]} ${msLabel(model[i].plt)}`).join(", ");
  if (s.src === "model") return `${head} Model: ${modelList}.`;
  const meas = PROTOS.map((proto) => ({ proto, run: measuredRun(s.rtt, s.rate, proto, s.k) }));
  const parts = meas
    .filter((m) => m.run)
    .map((m) => `${NAMES[m.proto]} <strong>${msLabel(m.run!.plt[0])}</strong> (${msLabel(m.run!.plt[1])} to ${msLabel(m.run!.plt[2])})`);
  return `${head} Measured, median and range of ${meas[0].run?.runs ?? 0} runs: ${parts.join(", ")}. Model: ${modelList}.`;
}

// ---------- figure ----------

export interface Props {
  rtt?: unknown;
  rate?: unknown;
  k?: unknown;
  src?: unknown;
}

export function initial(props: Props = {}): State {
  const pick = (v: unknown, xs: number[], d: number) => (xs.includes(Number(v)) ? Number(v) : d);
  return {
    src: props.src === "model" ? "model" : "measured",
    rtt: pick(props.rtt, RTTS, 50),
    rate: pick(props.rate, RATES, 10),
    k: pick(props.k, KS, 6),
    n: OBJECTS,
  };
}

function group(name: string, label: string, values: (number | string)[], cur: number | string, fmt: (v: number | string) => string): string {
  return `<div class="hw-group" role="group" aria-label="${esc(label)}"><span class="hw-glabel">${esc(label)}</span>${values
    .map((v) => `<button type="button" data-${name}="${v}" aria-pressed="${v === cur}" disabled>${esc(fmt(v))}</button>`)
    .join("")}</div>`;
}

export function render(props: Props = {}): string {
  const s = initial(props);
  return `<figure class="hw" data-src="${s.src}" data-rtt="${s.rtt}" data-rate="${s.rate}" data-k="${s.k}" data-n="${s.n}">
<div class="hw-controls">
${group("src", "show", ["measured", "model"], s.src, (v) => (v === "model" ? "model" : "measured"))}
${group("rtt", "round trip", RTTS, s.rtt, (v) => `${v} ms`)}
${group("rate", "link", RATES, s.rate, (v) => `${v} Mbit/s`)}
${group("k", "HTTP/1.x connections", KS, s.k, (v) => String(v))}
<label class="hw-slider" data-part="n-slider"${s.src === "model" ? "" : " hidden"}><span>objects <output name="n-out">${s.n}</output></span><input type="range" name="n" min="1" max="100" step="1" value="${s.n}" aria-label="objects on the page, model only" aria-valuetext="${s.n} objects" disabled></label>
</div>
<div class="hw-legend" aria-hidden="true"><span class="hw-key-q">queued</span><span class="hw-key-c">TCP handshake</span><span class="hw-key-w">request to first byte</span><span class="hw-key-r">receiving</span><span class="hw-key-p">page loaded</span></div>
<div class="hw-plot" data-part="chart">${chart(s)}</div>
<p class="hw-readout" data-part="readout" aria-live="polite">${readout(s)}</p>
<figcaption>One row per response, HTML first, on a time axis shared by the three protocols. Measured: the median of 5 page loads (Node.js server, Python client, Linux TCP with Reno, no TLS) across a user-space emulated link with no loss. Model: the packet-level simulation in the text, computed in the browser; it is a simulation, not a measurement.</figcaption>
</figure>`;
}
