// Markup for the GFS write figure, a static figure built from the record-append
// simulation in model.ts. Two presets:
//   path    a sequence diagram of every message in an append where all
//           replicas succeed (steps 1 to 7 and the lease grant), with the
//           data-push times the model computes for step 3;
//   append  the chunk on each replica, drawn to scale, at four moments: before
//           the append, after an attempt that fails at secondary B, after the
//           client's retry, and after an append that does not fit the chunk.
//           The region states come from comparing the replicas.
// The sequence diagram is drawn twice, at page and at phone width, and the
// stylesheet shows one; the chunk panels are drawn once.

import { instancePrefix } from "../../shared/dom";
import { esc } from "../../shared/format";
import {
  CHAIN,
  CHUNK_MIB,
  duplicates,
  readerView,
  regions,
  steps,
  type Msg,
  type MsgKind,
  type NodeId,
  type Region,
  type Replica,
  type ReplicaId,
  type Seg,
  type Step,
} from "./model";

export interface Props {
  preset?: unknown;
}

export type Preset = "path" | "append";
/** "ok" and "fail" are the names the note used for the stepper's two copies. */
export const presetKey = (v: unknown): Preset => (v === "append" || v === "fail" ? "append" : "path");

const f1 = (v: number): string => v.toFixed(1);
const ms = (s: number): string => `${(s * 1000).toFixed(0)} ms`;

const KINDS: MsgKind[] = ["meta", "data", "ctrl", "err"];
export const KIND_LABEL: Record<MsgKind, string> = { meta: "metadata", data: "data", ctrl: "control", err: "error" };

// ---------------------------------------------------------------- sequence diagram

/** Lifelines left to right: the master, the client, then the replicas in chain order. */
export const LANES: NodeId[] = ["M", "C", ...CHAIN];
const LANE_NAME: Record<NodeId, [string, string]> = {
  M: ["Master", "M"],
  C: ["Client", "C"],
  A: ["A, secondary", "A"],
  P: ["P, primary", "P"],
  B: ["B, secondary", "B"],
};

export interface SeqGeom {
  W: number;
  /** x of the first and last lifeline. */
  x0: number;
  x1: number;
  wide: boolean;
}
export const SEQ_WIDE: SeqGeom = { W: 600, x0: 236, x1: 556, wide: true };
export const SEQ_NARROW: SeqGeom = { W: 360, x0: 62, x1: 336, wide: false };

const HEAD = 34;
const ROW = 26;
const STAGGER = 9;

/** The rows of the diagram: every step of the scenario that sends a message. */
export const seqRows = (all: Step[]): Step[] => all.filter((s) => s.msgs.length > 0);

/** Messages in one row are staggered downward when they share a sender or carry data (the chain is pipelined). */
const staggered = (s: Step): boolean => s.msgs.some((m) => m.kind === "data") || new Set(s.msgs.map((m) => m.from)).size < s.msgs.length;

const shortTitle = (t: string): string => /^(\d+)\./.exec(t)?.[1] ?? "lease";

export function seqHeight(rows: Step[]): number {
  return HEAD + rows.reduce((h, s) => h + ROW + (staggered(s) ? (s.msgs.length - 1) * STAGGER : 0), 0) + 8;
}

export function sequence(rows: Step[], g: SeqGeom, uid: string): string {
  const H = seqHeight(rows);
  const lx = (n: NodeId) => g.x0 + (LANES.indexOf(n) / (LANES.length - 1)) * (g.x1 - g.x0);
  const label = rows.map((s) => `${s.title}: ${s.msgs.map((m) => `${m.from} to ${m.to} (${KIND_LABEL[m.kind]})`).join(", ")}`).join("; ");
  const out: string[] = [
    `<svg class="gw-svg gw-seq ${g.wide ? "gw-wide" : "gw-narrow"}" viewBox="0 0 ${g.W} ${H}" role="img" aria-label="${esc(`Messages of a simulated GFS record append, in order. ${label}.`)}">`,
    `<defs>${KINDS.map((k) => `<marker id="${uid}-${k}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L8 4L0 8Z" class="gw-head-${k}"/></marker>`).join("")}</defs>`,
  ];
  for (const n of LANES) {
    const x = f1(lx(n));
    out.push(`<text class="gw-name" x="${x}" y="14" text-anchor="middle">${esc(LANE_NAME[n][g.wide ? 0 : 1])}</text>`);
    out.push(`<line class="gw-life" x1="${x}" x2="${x}" y1="22" y2="${H - 4}"/>`);
  }
  let y = HEAD;
  rows.forEach((s, i) => {
    const stag = staggered(s);
    const h = ROW + (stag ? (s.msgs.length - 1) * STAGGER : 0);
    if (i % 2 === 0) out.push(`<rect class="gw-band" x="0" y="${y}" width="${g.W}" height="${h}"/>`);
    const ty = y + ROW / 2 + 4;
    out.push(`<text class="gw-rowlabel" x="6" y="${ty}">${esc(g.wide ? s.title : shortTitle(s.title))}</text>`);
    s.msgs.forEach((m: Msg, k) => {
      const my = y + ROW / 2 + (stag ? k * STAGGER : 0);
      const xa = lx(m.from);
      const xb = lx(m.to);
      const dir = Math.sign(xb - xa);
      out.push(`<line class="gw-msg gw-k-${m.kind}" x1="${f1(xa + dir * 3)}" y1="${f1(my)}" x2="${f1(xb - dir * 4)}" y2="${f1(my)}" marker-end="url(#${uid}-${m.kind})"/>`);
    });
    y += h;
  });
  out.push(`</svg>`);
  return out.join("");
}

const legendItems = (items: [string, string][]): string =>
  items.map(([c, t]) => `<li><span class="gw-key ${c}"></span><span>${esc(t)}</span></li>`).join("");

function path(): string {
  const all = steps("ok");
  const rows = seqRows(all);
  const uid = instancePrefix("gw");
  const p = all.find((s) => s.push)!.push!;
  return [
    `<figure class="gw" data-preset="path">`,
    sequence(rows, SEQ_WIDE, `${uid}w`),
    sequence(rows, SEQ_NARROW, `${uid}n`),
    `<ul class="gw-legend">${legendItems([
      ["gw-key-meta", "metadata"],
      ["gw-key-data", "data"],
      ["gw-key-ctrl", "control"],
    ])}</ul>`,
    `<p class="gw-push">Step 3 for the ${p.bytes / (1 << 20)} MiB record over 100 Mbps links: <b>${ms(p.chain)}</b> with 64 KiB pieces forwarded along the chain, ${ms(p.storeForward)} if each replica forwards only the whole record, ${ms(p.star)} if the client sends to each replica itself.</p>`,
    `<figcaption>Simulation of one record append in which every replica succeeds; not a trace. Time runs downward. The lease grant happens only when no replica holds a lease, and a client with a cached primary skips steps 1 and 2. Push times come from a piece-by-piece model of full-duplex links with 0.1 ms per hop; the 64 KiB forwarding unit is an assumption, since GFS does not state one.</figcaption>`,
    `</figure>`,
  ].join("");
}

// ---------------------------------------------------------------- chunk panels

export const STRIP_W = 300;
const SL = 34;
const SR = 292;
const STRIP_Y = 4;
const SROW = 21;
const BAR = 15;
export const STRIP_H = STRIP_Y + 3 * SROW + 6 + BAR + 16;

export function strips(reps: Record<ReplicaId, Replica>, aria: string): string {
  const x = (mib: number) => SL + (mib / CHUNK_MIB) * (SR - SL);
  const out: string[] = [`<svg class="gw-svg gw-strip" viewBox="0 0 ${STRIP_W} ${STRIP_H}" role="img" aria-label="${esc(aria)}">`];
  const seg = (y: number, s0: number, s1: number, cls: string, text: string, title: string) => {
    const w = x(s1) - x(s0);
    out.push(
      `<g class="${cls}"><rect x="${f1(x(s0))}" y="${y}" width="${f1(Math.max(w, 1))}" height="${BAR}"><title>${esc(title)}</title></rect>` +
        (text && w > text.length * 6 + 4 ? `<text x="${f1(x(s0) + w / 2)}" y="${y + 11.5}" text-anchor="middle">${esc(text)}</text>` : "") +
        `</g>`,
    );
  };
  CHAIN.forEach((r, i) => {
    const y = STRIP_Y + i * SROW;
    out.push(`<text class="gw-rowlabel" x="${SL - 6}" y="${y + 11.5}" text-anchor="end">${r}</text>`);
    out.push(`<rect class="gw-empty" x="${SL}" y="${y}" width="${f1(SR - SL)}" height="${BAR}"/>`);
    for (const sg of reps[r].segs as Seg[]) {
      const a = sg.start;
      const b = sg.start + sg.len;
      if (sg.kind === "rec") seg(y, a, b, "gw-seg gw-rec", sg.rec ?? "", `${r}: ${sg.rec}, ${a} to ${b} MiB`);
      else if (sg.kind === "pad") seg(y, a, b, "gw-seg gw-pad", "pad", `${r}: padding, ${a} to ${b} MiB`);
      else seg(y, a, b, "gw-seg gw-junk", "?", `${r}: not the record, ${a} to ${b} MiB`);
    }
  });
  const ry = STRIP_Y + 3 * SROW + 6;
  out.push(`<text class="gw-rowlabel" x="${SL - 6}" y="${ry + 11.5}" text-anchor="end">state</text>`);
  out.push(`<rect class="gw-empty" x="${SL}" y="${ry}" width="${f1(SR - SL)}" height="${BAR}"/>`);
  for (const rg of regions(CHAIN.map((r) => reps[r])) as Region[]) {
    const w = x(rg.end) - x(rg.start);
    const long = rg.state === "defined" ? `${rg.rec}` : rg.state === "padding" ? "pad" : "inconsistent";
    const text = w > long.length * 6 + 4 ? long : rg.state === "inconsistent" ? "×" : long;
    seg(ry, rg.start, rg.end, `gw-seg gw-st-${rg.state}`, text, `${rg.start} to ${rg.end} MiB: ${rg.state}${rg.rec ? ` (${rg.rec})` : ""}`);
  }
  const ay = ry + BAR + 13;
  for (let t = 0; t <= CHUNK_MIB; t += 16) {
    out.push(`<text class="gw-tick" x="${f1(x(t))}" y="${ay}" text-anchor="${t === 0 ? "start" : t === CHUNK_MIB ? "end" : "middle"}">${t}${t === CHUNK_MIB ? " MiB" : ""}</text>`);
  }
  out.push(`</svg>`);
  return out.join("");
}

const regionText = (reps: Record<ReplicaId, Replica>): string =>
  regions(CHAIN.map((r) => reps[r]))
    .map((g) => `${g.start} to ${g.end} MiB ${g.state === "defined" ? `${g.rec} defined` : g.state}`)
    .join(", ");

export interface Moment {
  title: string;
  step: Step;
  note: string;
}

/** The four moments the append preset draws, each with a note computed from its replicas. */
export function moments(): Moment[] {
  const fail = steps("fail");
  const full = steps("full");
  const failed = fail.find((s) => s.title === "7. Report the failure")!;
  const retried = fail[fail.length - 1];
  const padded = full[full.length - 1];
  const twice = CHAIN.filter((r) => duplicates(retried.replicas[r]).length > 0);
  const read = [...new Set(CHAIN.map((r) => readerView(retried.replicas[r]).join(", ")))];
  const off = Math.max(...fail[0].replicas.P.segs.map((s) => s.start + s.len));
  const rec = fail.find((s) => s.push)!.push!;
  const big = full.find((s) => s.push)!.push!;
  const padStart = full[0].replicas.P.segs.reduce((m, s) => Math.max(m, s.start + s.len), 0);
  const mib = (b: number) => b / (1 << 20);
  return [
    { title: "Before the append", step: fail[0], note: `Every replica holds r1 and the chunk ends at ${off} MiB. The client appends a ${mib(rec.bytes)} MiB record ${rec.record}.` },
    { title: "Attempt 1: B fails", step: failed, note: `P and A wrote ${rec.record}; B did not. ${regionText(failed.replicas)}. P reports the error to the client.` },
    {
      title: "After the retry",
      step: retried,
      note: `The retry appends ${rec.record} at a new offset on all three. ${twice.join(" and ")} hold ${rec.record} twice. A reader that drops duplicate record ids gets ${read.length === 1 ? read[0] : read.join(" or ")} from any replica.`,
    },
    { title: "Record does not fit", step: padded, note: `Records fill ${padStart} MiB; ${mib(big.bytes)} MiB more for ${big.record} would pass ${CHUNK_MIB} MiB, so every replica pads to ${CHUNK_MIB} MiB and ${big.record} goes to the next chunk.` },
  ];
}

function append(): string {
  const panels = moments().map(
    (m) =>
      `<div class="gw-panel"><p class="gw-ptitle">${esc(m.title)}</p>${strips(m.step.replicas, `${m.title}: ${regionText(m.step.replicas)}`)}<p class="gw-pnote">${esc(m.note)}</p></div>`,
  );
  return [
    `<figure class="gw" data-preset="append">`,
    `<div class="gw-panels">${panels.join("")}</div>`,
    `<ul class="gw-legend">${legendItems([
      ["gw-key-rec", "record"],
      ["gw-key-inconsistent", "inconsistent, or not the record (?)"],
      ["gw-key-padding", "padding"],
      ["gw-key-defined", "defined"],
    ])}</ul>`,
    `<figcaption>Simulation of record appends to a file's last chunk on replicas A, P (the primary) and B; not a trace. Each row is one replica's chunk, drawn to scale in MiB. The state row comes from comparing the three replicas range by range: a record at the same offset on all three is defined, anything else is inconsistent.</figcaption>`,
    `</figure>`,
  ].join("");
}

export function render(props: Props = {}): string {
  return presetKey(props.preset) === "append" ? append() : path();
}
