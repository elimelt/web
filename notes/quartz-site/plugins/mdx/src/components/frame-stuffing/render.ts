// Markup for the frame-stuffing figure. Two presets:
//   encode  - one payload framed four ways (PPP byte stuffing, HDLC bit
//             stuffing, COBS, a length prefix), overhead marked, with what
//             each receiver decodes;
//   resync  - four short frames in one byte stream; flipping a bit shows how
//             much of the stream the receiver loses under each scheme.
// The build renders the whole figure; the browser redraws parts with the
// same functions.

import { esc } from "../../shared/format";
import {
  ACCM_DEFAULT,
  type Cell,
  type Encoded,
  MAX_PAYLOAD,
  PAYLOADS,
  STREAM_PAYLOADS,
  type Segment,
  type StreamScheme,
  encodeAll,
  firstByteOf,
  formatPayload,
  payloadById,
  receive,
  stream,
} from "./model";

export const hex2 = (b: number) => b.toString(16).toUpperCase().padStart(2, "0");

const NAMES: Record<string, string> = {
  ppp: "PPP byte stuffing",
  hdlc: "HDLC bit stuffing",
  cobs: "COBS",
  length: "Length prefix",
};

const KIND_LABEL: Record<string, string> = {
  flag: "delimiter",
  esc: "escape byte",
  mod: "escaped byte, XOR 0x20",
  stuff: "stuffed 0",
  code: "added code byte",
  codez: "code byte in place of a 0x00",
  len: "length field",
  data: "payload",
};

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

function cellHtml(c: Cell, bit: boolean, gap: boolean): string {
  const text = bit ? String(c.v) : hex2(c.v);
  const g = gap ? " fs-gap" : "";
  return `<span class="${bit ? "fs-b" : "fs-c"} fs-k-${c.kind}${g}" data-src="${c.src}" title="${esc(KIND_LABEL[c.kind])}">${text}</span>`;
}

export function cellsHtml(cells: Cell[], bit: boolean): string {
  // In the bit row, leave a small gap where a payload byte or a flag starts.
  let prevSrc: number | null = null;
  let prevFlag = false;
  return cells
    .map((c, i) => {
      const isFlag = c.kind === "flag";
      const gap = bit && i > 0 && (isFlag !== prevFlag || (c.kind === "data" && prevSrc !== null && c.src !== prevSrc));
      if (c.kind === "data") prevSrc = c.src;
      prevFlag = isFlag;
      return cellHtml(c, bit, gap);
    })
    .join("");
}

export function countText(e: Encoded): string {
  const unit = e.unit === "bit" ? "bit" : "byte";
  const wire = e.cells.length;
  const parts: string[] = [];
  if (e.id === "ppp") parts.push(plural(e.stuffing, "escape byte"));
  if (e.id === "hdlc") parts.push(plural(e.stuffing, "stuffed bit"));
  if (e.id === "cobs") parts.push(plural(e.stuffing, "added code byte"));
  if (e.id === "length") parts.push("2 length bytes");
  if (e.delimiter) parts.push(e.id === "cobs" ? "1 delimiter" : e.id === "hdlc" ? "16 flag bits" : "2 flags");
  else parts.push("no delimiter");
  return `${plural(e.payloadUnits, unit)} → ${wire} on the wire: ${parts.join(", ")}`;
}

export function rowsHtml(bytes: number[], accm: number): string {
  const all = encodeAll(bytes, accm);
  const payload = bytes.map((v, i) => ({ v, kind: "data" as const, src: i }));
  const head = `<section class="fs-scheme fs-payload"><div class="fs-head"><span class="fs-name">Payload</span><span class="fs-count">${plural(bytes.length, "byte")}</span></div><div class="fs-cells">${cellsHtml(payload, false)}</div></section>`;
  const rows = all.map(
    (e) =>
      `<section class="fs-scheme" data-scheme="${e.id}"><div class="fs-head"><span class="fs-name">${esc(NAMES[e.id])}</span><span class="fs-count">${esc(countText(e))}</span></div><div class="fs-cells${e.unit === "bit" ? " fs-bits" : ""}">${cellsHtml(e.cells, e.unit === "bit")}</div></section>`,
  );
  return head + rows.join("");
}

/** A sentence on what the receivers recovered. */
export function decodeNote(bytes: number[], accm: number, truncated: boolean): string {
  const all = encodeAll(bytes, accm);
  const same = all.filter((e) => e.decoded.length === bytes.length && e.decoded.every((b, i) => b === bytes[i]));
  const cut = truncated ? ` Only the first ${MAX_PAYLOAD} bytes are framed.` : "";
  if (!bytes.length) return `An empty payload still costs each scheme its delimiter or length field.${cut}`;
  return `Each receiver decodes the cells on the wire; ${same.length === all.length ? "all four" : `${same.length} of ${all.length}`} recover the ${plural(bytes.length, "payload byte")} exactly.${cut}`;
}

const LEGEND = [
  ["flag", "7E", "delimiter"],
  ["esc", "7D", "added by the scheme"],
  ["mod", "5E", "payload byte XOR 0x20"],
  ["codez", "03", "code byte in place of a 0x00"],
];

function legendHtml(): string {
  return LEGEND.map(([k, t, l]) => `<span class="fs-key"><span class="fs-sw fs-k-${k}">${t}</span>${esc(l)}</span>`).join("");
}

function presetButtons(chosen: string): string {
  return PAYLOADS.map((p) => `<button type="button" name="p-${p.id}" data-payload="${p.id}" aria-pressed="${p.id === chosen}" disabled>${esc(p.label)}</button>`).join("");
}

function renderEncode(payloadId: string, accmOn: boolean): string {
  const p = payloadById(payloadId);
  const accm = accmOn ? ACCM_DEFAULT : 0;
  return [
    `<figure class="fs" data-preset="encode" data-payload="${p.id}" data-accm="${accmOn ? 1 : 0}">`,
    `<div class="fs-controls">`,
    `<label class="fs-text"><span>Payload</span><input type="text" name="payload" value="${esc(formatPayload(p.bytes))}" spellcheck="false" autocomplete="off" disabled></label>`,
    `<div class="fs-presets">${presetButtons(p.id)}</div>`,
    `<label class="fs-check"><input type="checkbox" name="accm"${accmOn ? " checked" : ""} disabled><span>PPP also escapes 0x00 to 0x1F (the default asynchronous map)</span></label>`,
    `</div>`,
    `<div class="fs-rows" data-part="rows">${rowsHtml(p.bytes, accm)}</div>`,
    `<p class="fs-note" data-part="note" aria-live="polite">${esc(decodeNote(p.bytes, accm, false))}</p>`,
    `<div class="fs-legend">${legendHtml()}</div>`,
    `<figcaption>One payload framed four ways, computed in the browser. HDLC sends each byte least significant bit first, so its bit row reads each byte backwards. Type text, with <code>\\x7e</code> for a raw byte, or pick an example; hover over or tap a byte to find it in every row.</figcaption>`,
    `</figure>`,
  ].join("");
}

// ---- resync ---------------------------------------------------------------------------------

const STREAM_NAMES: Record<StreamScheme, string> = { ppp: "PPP", cobs: "COBS", length: "Length prefix" };

export function corruptWire(scheme: StreamScheme, flips: Set<number>): number[] {
  return stream(scheme, STREAM_PAYLOADS).map((w, i) => (flips.has(i) ? w.v ^ 1 : w.v));
}

function quoted(bytes: number[]): string {
  return `“${formatPayload(bytes)}”`;
}

export function segmentText(s: Segment, scheme: StreamScheme): string {
  const n = plural(s.end - s.start, "byte");
  switch (s.status) {
    case "ok":
      return `${quoted(s.payload)} delivered`;
    case "wrong":
      return `${quoted(s.payload)} accepted, but it was never sent`;
    case "fcs":
      return `${n} dropped: the FCS does not match`;
    case "invalid":
      return `${n} dropped: not a valid ${scheme === "ppp" ? "PPP" : "COBS"} encoding`;
    case "incomplete":
      return s.waiting ? `waiting for ${plural(s.waiting, "more byte")} to finish a frame` : `${n} with no closing delimiter yet`;
  }
}

export function resyncState(scheme: StreamScheme, flips: Set<number>) {
  const sent = stream(scheme, STREAM_PAYLOADS);
  const wire = corruptWire(scheme, flips);
  const segs = receive(scheme, wire, STREAM_PAYLOADS);
  const delivered = segs.filter((s) => s.status === "ok").length;
  return { sent, wire, segs, delivered };
}

export function wireHtml(scheme: StreamScheme, flips: Set<number>): string {
  const { sent, wire, segs } = resyncState(scheme, flips);
  const segAt = new Map<number, Segment>();
  for (const s of segs) for (let i = s.start; i < s.end; i++) segAt.set(i, s);
  return wire
    .map((v, i) => {
      const w = sent[i];
      const seg = segAt.get(i);
      const cls = [
        "fs-c",
        "fs-w",
        w.frame < 0 ? "fs-k-flag" : `fs-f${w.frame % 2}`,
        w.kind === "len" ? "fs-k-len" : "",
        flips.has(i) ? "fs-x" : "",
        seg ? `fs-s-${seg.status}` : "",
      ]
        .filter(Boolean)
        .join(" ");
      const what = w.frame < 0 ? "delimiter" : `frame ${w.frame + 1}${w.kind === "len" ? ", length field" : ""}`;
      return `<button type="button" class="${cls}" data-i="${i}" aria-label="Byte ${i + 1}, ${what}: ${hex2(v)}. Flip its lowest bit." disabled>${hex2(v)}</button>`;
    })
    .join("");
}

export function rxHtml(scheme: StreamScheme, flips: Set<number>): string {
  const { segs } = resyncState(scheme, flips);
  return segs.map((s) => `<li class="fs-s-${s.status}">${esc(segmentText(s, scheme))}</li>`).join("");
}

export function verdict(scheme: StreamScheme, flips: Set<number>): string {
  const { delivered, segs } = resyncState(scheme, flips);
  const total = STREAM_PAYLOADS.length;
  const flipped = flips.size ? `${plural(flips.size, "bit")} flipped. ` : "No bits flipped. ";
  const stuck = segs.some((s) => s.status === "incomplete" && s.waiting)
    ? " The receiver has lost its place in the stream: it will read the next bytes that arrive as the rest of a frame."
    : "";
  return `${flipped}Delivered ${delivered} of ${total} frames.${stuck}`;
}

function schemeTabs(chosen: StreamScheme): string {
  return (Object.keys(STREAM_NAMES) as StreamScheme[])
    .map((s) => `<button type="button" name="s-${s}" data-scheme="${s}" aria-pressed="${s === chosen}" disabled>${STREAM_NAMES[s]}</button>`)
    .join("");
}

export function defaultFlips(scheme: StreamScheme): Set<number> {
  return new Set([firstByteOf(scheme)]);
}

function renderResync(scheme: StreamScheme): string {
  const flips = defaultFlips(scheme);
  return [
    `<figure class="fs fs-resync" data-preset="resync" data-scheme="${scheme}">`,
    `<div class="fs-tabs" role="group" aria-label="Framing scheme">${schemeTabs(scheme)}</div>`,
    `<div class="fs-cells fs-wirebox" data-part="wire">${wireHtml(scheme, flips)}</div>`,
    `<ol class="fs-rx" data-part="rx">${rxHtml(scheme, flips)}</ol>`,
    `<p class="fs-note" data-part="verdict" aria-live="polite">${esc(verdict(scheme, flips))}</p>`,
    `<div class="fs-actions"><span class="fs-hint">Click a byte to flip its lowest bit.</span><button type="button" name="reset" disabled>Back to one error</button></div>`,
    `<figcaption>Four frames, “HELO”, “ls ~”, “a}b” and “QUIT”, each followed by PPP's 16-bit FCS, sent as one byte stream (a simulation run in the browser). The first byte of frame 1 has one bit flipped (red). Shading alternates between the sender's frames; the line under each byte shows how the receiver used it: green delivered, red dropped, dashed still waiting. Length prefix uses a one-byte count.</figcaption>`,
    `</figure>`,
  ].join("");
}

export interface Props {
  preset?: string;
  payload?: string;
  accm?: string | boolean;
  scheme?: string;
}

export function render(props: Props): string {
  if (props.preset === "resync") {
    const s = (["ppp", "cobs", "length"].includes(props.scheme ?? "") ? props.scheme : "length") as StreamScheme;
    return renderResync(s);
  }
  return renderEncode(props.payload ?? "shell", props.accm === true || props.accm === "true");
}
