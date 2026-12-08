// Markup for the hol-loss figure. The build draws the starting scenario; the
// client redraws the strip, the two timelines and the readout from the same
// functions when the reader loses another packet, changes the round trip or
// changes the server's scheduling.

import { esc, num } from "../../shared/format";
import { type Config, droppable, type Proto, type Result, type Sched, simulate, streamOf, total } from "./model";

export const RTTS = [20, 50, 100];
export const TX_MS = 1; // a 1500-byte packet at 12 Mbit/s
export const STREAMS = 3;
export const PER_STREAM = 10;
export const NAMES = ["A", "B", "C"];
const COLORS = ["var(--fig-blue)", "var(--fig-green)", "var(--fig-purple)"];

export interface State {
  rtt: number;
  sched: Sched;
  drop: number | null;
}

export const config = (s: State): Config => ({
  rttMs: s.rtt,
  txMs: TX_MS,
  streams: STREAMS,
  perStream: PER_STREAM,
  sched: s.sched,
  drop: s.drop,
});

export const W = 640;
const X0 = 26; // lane labels sit left of this
const X1 = W - 8;
const TITLE = 22;
const LANE = 28;
const GAP = 14;
const PANEL = TITLE + STREAMS * LANE;
const AXIS = 28;
export const H = 2 * PANEL + GAP + AXIS;
const f1 = (v: number) => v.toFixed(1);

function tickStep(max: number): number {
  for (const s of [10, 20, 25, 50, 100]) if (max / s <= 6) return s;
  return 200;
}

const TITLES: Record<Proto, string> = {
  tcp: "HTTP/2 over TCP: one ordered byte stream",
  quic: "HTTP/3 over QUIC: streams ordered separately",
};

export function results(s: State): { tcp: Result; quic: Result; clean: Result } {
  const c = config(s);
  return { tcp: simulate("tcp", c), quic: simulate("quic", c), clean: simulate("tcp", { ...c, drop: null }) };
}

export function chart(s: State): string {
  const { tcp, quic } = results(s);
  const tmax = Math.max(tcp.end, quic.end) * 1.04;
  const sx = (t: number) => X0 + (t / tmax) * (X1 - X0);
  const out: string[] = [];
  const step = tickStep(tmax);
  const plotBottom = 2 * PANEL + GAP;
  const ticks: number[] = [];
  for (let t = 0; t <= tmax; t += step) ticks.push(t);
  for (const t of ticks) {
    const x = sx(t);
    const anchor = t === 0 ? "start" : x > X1 - 24 ? "end" : "middle";
    out.push(`<text class="hl-tick" x="${f1(t === 0 ? X0 : x)}" y="${plotBottom + 20}" text-anchor="${anchor}">${t === 0 ? "0" : `${t} ms`}</text>`);
  }
  [tcp, quic].forEach((r, pi) => {
    const top = pi * (PANEL + GAP);
    const y0 = top + TITLE;
    out.push(`<text class="hl-title" x="${X0}" y="${top + 15}">${esc(TITLES[r.proto])}</text>`);
    for (const t of ticks) out.push(`<line class="hl-grid" x1="${f1(sx(t))}" x2="${f1(sx(t))}" y1="${y0}" y2="${y0 + STREAMS * LANE}"/>`);
    for (let k = 0; k < STREAMS; k++) {
      const yc = y0 + k * LANE + LANE / 2;
      out.push(`<line class="hl-lane" x1="${X0}" x2="${X1}" y1="${yc}" y2="${yc}"/>`);
      out.push(`<text class="hl-name" x="${X0 - 9}" y="${yc + 5}" text-anchor="middle" style="fill:${COLORS[k]}">${NAMES[k]}</text>`);
    }
    if (r.detectAt !== null) {
      const x = f1(sx(r.detectAt));
      out.push(`<line class="hl-detect" x1="${x}" x2="${x}" y1="${y0 - 3}" y2="${y0 + STREAMS * LANE}"/>`);
    }
    const held: string[] = [];
    const marks: string[] = [];
    for (const p of r.pkts) {
      const yc = y0 + p.stream * LANE + LANE / 2;
      if (p.lost) {
        const xl = sx(p.i * TX_MS + TX_MS + s.rtt / 2); // when the original would have arrived
        marks.push(`<path class="hl-lost" d="M${f1(xl - 5)} ${f1(yc - 5)}l10 10m0 -10l-10 10"/>`);
      }
      if (p.delivered - p.arrived > 1e-9) {
        held.push(`<line class="hl-held" x1="${f1(sx(p.arrived))}" x2="${f1(sx(p.delivered))}" y1="${yc}" y2="${yc}"/>`);
      }
      marks.push(`<line class="hl-tickmark" x1="${f1(sx(p.delivered))}" x2="${f1(sx(p.delivered))}" y1="${f1(yc - 9)}" y2="${f1(yc + 9)}" style="stroke:${COLORS[p.stream]}"/>`);
    }
    out.push(`<g>${held.join("")}</g><g>${marks.join("")}</g>`);
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="hl-chart" role="img" aria-label="${esc(ariaSummary(s))}">${out.join("")}</svg>`;
}

const ms = (t: number) => `${num(t, Math.abs(t - Math.round(t)) < 1e-6 ? 0 : 1)} ms`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function heldText(r: Result): string {
  const held = r.streams.filter((x) => x.held > 0);
  if (!held.length) return "no stream held data";
  const longest = Math.max(...held.map((x) => x.hold));
  const which = held.length === r.streams.length ? "every stream" : `${plural(held.length, "stream")} (${held.map((x) => NAMES[x.stream]).join(", ")})`;
  return `${which} held arrived data, for up to ${ms(longest)}`;
}

const RULES: Record<string, string> = {
  dupack: "the third duplicate ACK",
  packet: "the packet threshold",
  time: "the time threshold",
};

export function readout(s: State): string {
  const { tcp, quic, clean } = results(s);
  if (s.drop === null) {
    return `No packet lost: every stream reaches the application as its packets arrive, and the last at ${ms(clean.end)}. Select a packet in the strip to lose it.`;
  }
  const lost = tcp.pkts[s.drop];
  const head = `Packet ${s.drop + 1} (stream ${NAMES[lost.stream]}) lost; without the loss the transfer ends at ${ms(clean.end)}.`;
  const det =
    tcp.detectAt === quic.detectAt
      ? `Both senders detect the loss at ${ms(tcp.detectAt!)} (${RULES[tcp.rule!]} for TCP, ${RULES[quic.rule!]} for QUIC).`
      : `TCP detects it at ${ms(tcp.detectAt!)} (${RULES[tcp.rule!]}), QUIC at ${ms(quic.detectAt!)} (${RULES[quic.rule!]}).`;
  const quicOthers = quic.streams.filter((x) => x.held === 0);
  const othersEnd = quicOthers.length ? `; the others finish by ${ms(Math.max(...quicOthers.map((x) => x.end)))}` : "";
  return `${head} ${det} <strong>TCP</strong>: ${heldText(tcp)}. <strong>QUIC</strong>: ${heldText(quic)}${othersEnd}.`;
}

function ariaSummary(s: State): string {
  const plain = readout(s).replace(/<[^>]+>/g, "");
  return `Delivery timelines of ${STREAMS} streams of ${PER_STREAM} packets each, ${s.rtt} ms round trip, ${s.sched === "interleaved" ? "interleaved" : "sent one after another"}, simulated for TCP and QUIC. ${plain}`;
}

export function strip(s: State): string {
  const c = config(s);
  const cells: string[] = [];
  for (let i = 0; i < total(c); i++) {
    const { stream } = streamOf(i, c);
    const can = droppable(i, c);
    const lost = s.drop === i;
    const label = `Packet ${i + 1}, stream ${NAMES[stream]}${lost ? ", lost; select to restore" : can ? "; select to lose it" : "; the last three packets cannot be lost in this simulation"}`;
    cells.push(
      `<button type="button" class="hl-pkt${lost ? " hl-pkt-lost" : ""}" data-i="${i}" data-s="${stream}" aria-pressed="${lost}" aria-label="${esc(label)}" title="${esc(label)}"${can ? "" : ' data-fixed="1"'} disabled>${lost ? "✕" : NAMES[stream]}</button>`,
    );
  }
  return cells.join("");
}

// ---------- figure ----------

export interface Props {
  rtt?: unknown;
  sched?: unknown;
  drop?: unknown;
}

export function initial(props: Props = {}): State {
  const rtt = RTTS.includes(Number(props.rtt)) ? Number(props.rtt) : 50;
  const sched: Sched = props.sched === "sequential" ? "sequential" : "interleaved";
  const s: State = { rtt, sched, drop: null };
  if (props.drop !== "none") {
    const d = Number(props.drop ?? 8) - 1; // the attribute counts packets from 1
    s.drop = Number.isInteger(d) && droppable(d, config(s)) ? d : 7;
  }
  return s;
}

function group(name: string, label: string, values: (number | string)[], cur: number | string, fmt: (v: number | string) => string): string {
  return `<div class="hl-group" role="group" aria-label="${esc(label)}"><span class="hl-glabel">${esc(label)}</span>${values
    .map((v) => `<button type="button" data-${name}="${v}" aria-pressed="${v === cur}" disabled>${esc(fmt(v))}</button>`)
    .join("")}</div>`;
}

export function render(props: Props = {}): string {
  const s = initial(props);
  return `<figure class="hl" data-rtt="${s.rtt}" data-sched="${s.sched}" data-drop="${s.drop ?? "none"}">
<div class="hl-controls">
${group("rtt", "round trip", RTTS, s.rtt, (v) => `${v} ms`)}
${group("sched", "server sends", ["interleaved", "sequential"], s.sched, (v) => (v === "interleaved" ? "interleaved" : "one at a time"))}
</div>
<p class="hl-strip-label">Packets in the order the server sends them. Select one to lose it; the outlined last three cannot be lost.</p>
<div class="hl-strip" data-part="strip">${strip(s)}</div>
<div class="hl-legend" aria-hidden="true"><span class="hl-key-d">delivered to the application</span><span class="hl-key-h">arrived, held for an earlier packet</span><span class="hl-key-x">lost</span><span class="hl-key-t">loss detected</span></div>
<div class="hl-plot" data-part="chart">${chart(s)}</div>
<p class="hl-readout" data-part="readout" aria-live="polite">${readout(s)}</p>
<figcaption>A simulation, not a measurement: ${STREAMS} responses of ${PER_STREAM} packets each over a 12 Mbit/s link (1 ms per 1500-byte packet), with the sender's window covering the whole transfer. Loss detection follows RFC 5681 for TCP and RFC 9002 for QUIC; the last three packets cannot be lost, because a timer, which the simulation leaves out, would detect their loss.</figcaption>
</figure>`;
}
