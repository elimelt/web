// Framing schemes for the frame-stuffing figure, free of the DOM so the
// tests and the build run the same code as the browser.
//
//   PPP byte stuffing   RFC 1662 section 4.2: 0x7D, 0x7E and the control
//                       characters set in the ACCM go out as 0x7D, byte ^ 0x20.
//   HDLC bit stuffing   RFC 1662 section 5: octets least significant bit first,
//                       a 0 inserted after every five contiguous 1s.
//   COBS                Cheshire and Baker (1999): each zero byte, and a
//                       phantom zero at the end, becomes a code byte giving
//                       the distance to it; a run of 254 nonzero bytes is cut
//                       with code 0xFF, which stands for no zero.
//   Length prefix       a count in front of the payload and no delimiter.

export const FLAG = 0x7e;
export const ESC = 0x7d;
export const ACCM_DEFAULT = 0xffffffff;
export const MAX_PAYLOAD = 32;

/** What a cell on the wire is: delimiter, overhead, or carried data. */
export type Kind =
  | "flag" // PPP or HDLC flag, COBS 0x00 delimiter
  | "esc" // PPP escape byte 0x7D (overhead)
  | "mod" // PPP byte sent XORed with 0x20 (stands for a payload byte)
  | "stuff" // HDLC stuffed 0 bit (overhead)
  | "code" // COBS code byte added to the payload (overhead)
  | "codez" // COBS code byte that takes the place of a payload zero
  | "len" // length field (overhead)
  | "data";

export interface Cell {
  v: number;
  kind: Kind;
  /** Index of the payload byte this cell carries, or -1. */
  src: number;
}

export const isOverhead = (k: Kind) => k === "esc" || k === "stuff" || k === "code" || k === "len";

// ---- payload text -------------------------------------------------------------------

/** Parses typed text: characters as UTF-8, \xNN as one byte, \\ as a backslash. */
export function parsePayload(text: string): { bytes: number[]; truncated: boolean } {
  const out: number[] = [];
  const enc = new TextEncoder();
  for (let i = 0; i < text.length; ) {
    const m = /^\\x([0-9a-fA-F]{2})/.exec(text.slice(i));
    if (m) {
      out.push(parseInt(m[1], 16));
      i += 4;
    } else if (text.startsWith("\\\\", i)) {
      out.push(0x5c);
      i += 2;
    } else {
      const cp = text.codePointAt(i)!;
      const ch = String.fromCodePoint(cp);
      out.push(...enc.encode(ch));
      i += ch.length;
    }
  }
  return { bytes: out.slice(0, MAX_PAYLOAD), truncated: out.length > MAX_PAYLOAD };
}

/** The inverse for presets: printable ASCII as itself, everything else as \xNN. */
export function formatPayload(bytes: number[]): string {
  return bytes
    .map((b) => (b === 0x5c ? "\\\\" : b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : `\\x${b.toString(16).padStart(2, "0")}`))
    .join("");
}

// ---- PPP ------------------------------------------------------------------------------

export function escapes(b: number, accm: number): boolean {
  return b === FLAG || b === ESC || (b < 32 && ((accm >>> b) & 1) === 1);
}

/** Stuffed body between two flags. */
export function pppStuff(bytes: number[], accm = 0): Cell[] {
  const out: Cell[] = [];
  bytes.forEach((b, i) => {
    if (escapes(b, accm)) out.push({ v: ESC, kind: "esc", src: i }, { v: b ^ 0x20, kind: "mod", src: i });
    else out.push({ v: b, kind: "data", src: i });
  });
  return out;
}

export function pppFrame(bytes: number[], accm = 0): Cell[] {
  const flag: Cell = { v: FLAG, kind: "flag", src: -1 };
  return [flag, ...pppStuff(bytes, accm), { ...flag }];
}

/** Receiver: undoes the escapes of a body; throws on a flag or a dangling escape. */
export function pppUnstuff(body: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < body.length; i++) {
    let b = body[i];
    if (b === FLAG) throw new Error("flag in body");
    if (b === ESC) {
      if (i + 1 >= body.length || body[i + 1] === FLAG) throw new Error("escape followed by a flag aborts the frame");
      b = body[++i] ^ 0x20;
    }
    out.push(b);
  }
  return out;
}

// ---- HDLC bit stuffing ------------------------------------------------------------

const FLAG_BITS = [0, 1, 1, 1, 1, 1, 1, 0];

export function hdlcStuff(bytes: number[]): Cell[] {
  const out: Cell[] = [];
  let ones = 0;
  bytes.forEach((b, i) => {
    for (let k = 0; k < 8; k++) {
      const bit = (b >> k) & 1;
      out.push({ v: bit, kind: "data", src: i });
      ones = bit ? ones + 1 : 0;
      if (ones === 5) {
        out.push({ v: 0, kind: "stuff", src: -1 });
        ones = 0;
      }
    }
  });
  return out;
}

export function hdlcFrame(bytes: number[]): Cell[] {
  const flag = (): Cell[] => FLAG_BITS.map((v) => ({ v, kind: "flag" as Kind, src: -1 }));
  return [...flag(), ...hdlcStuff(bytes), ...flag()];
}

/** Receiver: drops the 0 after each five 1s; throws on six 1s or a partial octet. */
export function hdlcUnstuff(bits: number[]): number[] {
  const kept: number[] = [];
  let ones = 0;
  for (let i = 0; i < bits.length; i++) {
    const bit = bits[i];
    kept.push(bit);
    ones = bit ? ones + 1 : 0;
    if (ones === 5) {
      if (bits[i + 1] === 1) throw new Error("six 1s: a flag or an abort");
      i++;
      ones = 0;
    }
  }
  if (kept.length % 8) throw new Error("not a whole number of octets");
  const out: number[] = [];
  for (let i = 0; i < kept.length; i += 8) {
    let b = 0;
    for (let k = 0; k < 8; k++) b |= kept[i + k] << k;
    out.push(b);
  }
  return out;
}

// ---- COBS ------------------------------------------------------------------------------

/** COBS encoding without the trailing delimiter; matches the cobs package on PyPI. */
export function cobsEncode(bytes: number[]): Cell[] {
  const out: Cell[] = [{ v: 0, kind: "code", src: -1 }];
  let at = 0;
  let code = 1;
  let flushed = false;
  bytes.forEach((b, i) => {
    flushed = false;
    if (b) {
      out.push({ v: b, kind: "data", src: i });
      code++;
    }
    if (!b || code === 0xff) {
      out[at].v = code;
      at = out.length;
      // After a zero the next code byte stands in for that zero; after a
      // run of 254 nonzero bytes it is an extra byte.
      out.push(b ? { v: 0, kind: "code", src: -1 } : { v: 0, kind: "codez", src: i });
      code = 1;
      flushed = b !== 0;
    }
  });
  if (flushed) out.pop();
  else out[at].v = code;
  return out;
}

export function cobsFrame(bytes: number[]): Cell[] {
  return [...cobsEncode(bytes), { v: 0, kind: "flag", src: -1 }];
}

export function cobsDecode(wire: number[]): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < wire.length) {
    const code = wire[i];
    if (code === 0 || i + code > wire.length) throw new Error("bad code byte");
    for (let k = 1; k < code; k++) {
      if (wire[i + k] === 0) throw new Error("zero inside a block");
      out.push(wire[i + k]);
    }
    i += code;
    if (code < 0xff && i < wire.length) out.push(0);
  }
  return out;
}

// ---- length prefix ----------------------------------------------------------------

export function lengthFrame(bytes: number[], width = 2): Cell[] {
  const len: Cell[] = [];
  for (let k = width - 1; k >= 0; k--) len.push({ v: (bytes.length >> (8 * k)) & 0xff, kind: "len", src: -1 });
  return [...len, ...bytes.map((v, i) => ({ v, kind: "data" as Kind, src: i }))];
}

// ---- all four for one payload -----------------------------------------------------

export type SchemeId = "ppp" | "hdlc" | "cobs" | "length";

export interface Encoded {
  id: SchemeId;
  cells: Cell[];
  unit: "byte" | "bit";
  payloadUnits: number;
  stuffing: number; // overhead units (escapes, stuffed bits, added code bytes, length bytes)
  delimiter: number; // flag or delimiter units
  decoded: number[]; // what the receiver recovers from the body
}

export function encodeAll(bytes: number[], accm: number): Encoded[] {
  const count = (cells: Cell[], ...kinds: Kind[]) => cells.filter((c) => kinds.includes(c.kind)).length;
  const body = (cells: Cell[]) => cells.filter((c) => c.kind !== "flag").map((c) => c.v);
  const ppp = pppFrame(bytes, accm);
  const hdlc = hdlcFrame(bytes);
  const cobs = cobsFrame(bytes);
  const len = lengthFrame(bytes);
  return [
    { id: "ppp", cells: ppp, unit: "byte", payloadUnits: bytes.length, stuffing: count(ppp, "esc"), delimiter: 2, decoded: pppUnstuff(body(ppp)) },
    { id: "hdlc", cells: hdlc, unit: "bit", payloadUnits: 8 * bytes.length, stuffing: count(hdlc, "stuff"), delimiter: 16, decoded: hdlcUnstuff(body(hdlc)) },
    { id: "cobs", cells: cobs, unit: "byte", payloadUnits: bytes.length, stuffing: count(cobs, "code"), delimiter: 1, decoded: cobsDecode(body(cobs)) },
    { id: "length", cells: len, unit: "byte", payloadUnits: bytes.length, stuffing: 2, delimiter: 0, decoded: len.slice(2).map((c) => c.v) },
  ];
}

// ---- a stream of frames, and a receiver that finds them again -------------------

/** PPP's FCS-16 (CRC-16/X-25), RFC 1662 appendix C. */
export function fcs16(bytes: number[], start = 0xffff): number {
  let fcs = start;
  for (const b of bytes) {
    fcs ^= b;
    for (let k = 0; k < 8; k++) fcs = fcs & 1 ? (fcs >>> 1) ^ 0x8408 : fcs >>> 1;
  }
  return fcs;
}
/** The value fcs16 leaves over a frame that includes its own FCS. */
export const FCS_GOOD = 0xf0b8;

/** Payload followed by its FCS, complemented and least significant octet first. */
export function withFcs(bytes: number[]): number[] {
  const f = fcs16(bytes) ^ 0xffff;
  return [...bytes, f & 0xff, f >> 8];
}

export type StreamScheme = "ppp" | "cobs" | "length";

export interface WireByte {
  v: number;
  /** Sender's frame index, or -1 for a delimiter. */
  frame: number;
  kind: Kind;
}

/** The sender's byte stream for a list of payloads (PPP with ACCM 0, a 1-byte length). */
export function stream(scheme: StreamScheme, payloads: number[][]): WireByte[] {
  const out: WireByte[] = [];
  if (scheme === "ppp") out.push({ v: FLAG, frame: -1, kind: "flag" });
  payloads.forEach((p, f) => {
    const body = withFcs(p);
    const cells = scheme === "ppp" ? pppStuff(body) : scheme === "cobs" ? cobsFrame(body) : lengthFrame(body.slice(0, -2), 1).concat(body.slice(-2).map((v) => ({ v, kind: "data" as Kind, src: -1 })));
    for (const c of cells) out.push({ v: c.v, frame: c.kind === "flag" ? -1 : f, kind: c.kind });
    if (scheme === "ppp") out.push({ v: FLAG, frame: -1, kind: "flag" });
  });
  return out;
}

export type Status = "ok" | "wrong" | "fcs" | "invalid" | "incomplete";

export interface Segment {
  /** Wire positions [start, end) the receiver took as one frame. */
  start: number;
  end: number;
  status: Status;
  payload: number[];
  /** For incomplete: how many more bytes the receiver waits for. */
  waiting?: number;
}

function check(body: number[], sent: number[][]): { status: Status; payload: number[] } {
  if (body.length < 3 || fcs16(body) !== FCS_GOOD) return { status: "fcs", payload: body.slice(0, -2) };
  const payload = body.slice(0, -2);
  const known = sent.some((p) => p.length === payload.length && p.every((b, i) => b === payload[i]));
  return { status: known ? "ok" : "wrong", payload };
}

/** The receiver's reading of a byte stream: where it thinks frames are, and their fate. */
export function receive(scheme: StreamScheme, wire: number[], sent: number[][]): Segment[] {
  const segs: Segment[] = [];
  if (scheme === "length") {
    let pos = 0;
    while (pos < wire.length) {
      const need = 1 + wire[pos] + 2;
      if (pos + need > wire.length) {
        segs.push({ start: pos, end: wire.length, status: "incomplete", payload: [], waiting: pos + need - wire.length });
        break;
      }
      segs.push({ start: pos, end: pos + need, ...check(wire.slice(pos + 1, pos + need), sent) });
      pos += need;
    }
    return segs;
  }
  const delim = scheme === "ppp" ? FLAG : 0;
  let start = 0;
  for (let i = 0; i <= wire.length; i++) {
    if (i < wire.length && wire[i] !== delim) continue;
    if (i === wire.length) {
      if (i > start) segs.push({ start, end: i, status: "incomplete", payload: [] });
      break;
    }
    if (i > start) {
      const raw = wire.slice(start, i);
      try {
        const body = scheme === "ppp" ? pppUnstuff(raw) : cobsDecode(raw);
        segs.push({ start, end: i, ...check(body, sent) });
      } catch {
        segs.push({ start, end: i, status: "invalid", payload: [] });
      }
    }
    start = i + 1;
  }
  return segs;
}

// ---- presets ------------------------------------------------------------------------------

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/**
 * The first 20 bytes of a real IPv4 packet (frame 4 of http2-data-reassembly.pcap
 * in Wireshark's test suite), the header the checksum figure on the error
 * detection page uses.
 */
export const IPV4_HEADER = [0x45, 0x00, 0x02, 0x39, 0xc8, 0xc3, 0x40, 0x00, 0x40, 0x06, 0x0d, 0xd0, 0xac, 0x10, 0x05, 0x01, 0xac, 0x10, 0x05, 0x0a];

export const PAYLOADS: { id: string; label: string; bytes: number[] }[] = [
  { id: "shell", label: "Text with ~ and }", bytes: ascii("cd ~/{a,b}") },
  { id: "ipv4", label: "IPv4 header", bytes: IPV4_HEADER },
  { id: "flags", label: "All 0x7E", bytes: Array(8).fill(0x7e) },
  { id: "ones", label: "All 0xFF", bytes: Array(8).fill(0xff) },
];

export const payloadById = (id: string | undefined) => PAYLOADS.find((p) => p.id === id) ?? PAYLOADS[0];

/** The four short frames of the resynchronization preset. */
export const STREAM_PAYLOADS = ["HELO", "ls ~", "a}b", "QUIT"].map(ascii);

/** Wire position of the first byte of frame 1 (the one the preset corrupts). */
export function firstByteOf(scheme: StreamScheme, frame = 0): number {
  return stream(scheme, STREAM_PAYLOADS).findIndex((w) => w.frame === frame);
}
