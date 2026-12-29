// Four messages sent down one wire, framed in different ways, and the
// receivers that find them again. No DOM: the tests, the build and the page
// all run this file.
//
//   count  a one-byte length in front of each message
//   flag   PPP, RFC 1662 section 4: 7E between frames, 7D escapes, byte ^ 20
//   cobs   Cheshire and Baker (1999): 00 between frames, zeros become pointers
//   bits   HDLC, RFC 1662 section 5: 01111110 between frames, a 0 after five 1s
//   clock  frames of one fixed size, each beginning with the byte F6
//
// Every message is followed by the 16-bit check that PPP uses (FCS-16).

export type Scheme = "count" | "flag" | "cobs" | "bits" | "clock";
/** mark: ends a frame. help: other bytes that framing adds or rewrites. */
export type Kind = "mark" | "help" | "data" | "check";

export interface Cell {
  v: number;
  kind: Kind;
  /** The message this byte belongs to, or -1 for a mark between two. */
  msg: number;
  /** What the byte does, in a few words. */
  role: string;
}

export interface Message {
  name: string;
  bytes: number[];
}

const text = (s: string): Message => ({ name: s, bytes: [...s].map((c) => c.charCodeAt(0)) });
export const MESSAGES: Message[] = [text("cd ~"), text("{a}"), { name: "05 00 00 2A", bytes: [5, 0, 0, 42] }, text("bye")];

export const hex = (v: number): string => v.toString(16).toUpperCase().padStart(2, "0");

// ---- the check -------------------------------------------------------------

/** FCS-16 of RFC 1662 appendix C, a bit at a time. */
export function fcs(bytes: number[]): number {
  let r = 0xffff;
  for (const b of bytes) {
    r ^= b;
    for (let k = 0; k < 8; k++) r = r & 1 ? (r >>> 1) ^ 0x8408 : r >>> 1;
  }
  return r;
}
/** What fcs() leaves over a message followed by its own check. */
export const GOOD = 0xf0b8;

export const checked = (bytes: number[]): number[] => {
  const f = fcs(bytes) ^ 0xffff;
  return [...bytes, f & 0xff, f >> 8];
};

// ---- sending ---------------------------------------------------------------

export const FLAG = 0x7e;
export const ESC = 0x7d;
export const SYNC = 0xf6;

const label = (i: number, n: number): string => (i < n ? "data" : "check");
const own = (i: number, n: number): Kind => (i < n ? "data" : "check");

function body(scheme: "count" | "flag" | "cobs", m: Message, msg: number): Cell[] {
  const all = checked(m.bytes);
  const n = m.bytes.length;
  if (scheme === "count") {
    return [{ v: n, kind: "mark", msg, role: "count" }, ...all.map((v, i): Cell => ({ v, kind: own(i, n), msg, role: label(i, n) }))];
  }
  if (scheme === "flag") {
    return all.flatMap((v, i): Cell[] =>
      v === FLAG || v === ESC
        ? [
            { v: ESC, kind: "help", msg, role: "escape" },
            { v: v ^ 0x20, kind: "help", msg, role: `${hex(v)} rewritten` },
          ]
        : [{ v, kind: own(i, n), msg, role: label(i, n) }],
    );
  }
  // Messages here are far shorter than 254 bytes; cobs() below handles any length.
  let at = -1;
  return cobs(all).map((v, k): Cell => {
    if (k === 0) return { v, kind: "help", msg, role: "distance to the first 00" };
    at++;
    return all[at] === 0 ? { v, kind: "help", msg, role: "a 00, sent as the distance to the next" } : { v, kind: own(at, n), msg, role: label(at, n) };
  });
}

/** The bytes of a stream, as sent. */
export function send(scheme: Exclude<Scheme, "bits">, messages: Message[] = MESSAGES): Cell[] {
  if (scheme === "clock") {
    return messages.flatMap((m, msg) => {
      const padded = Array.from({ length: SLOT - 3 }, (_, i) => m.bytes[i] ?? 0);
      return [
        { v: SYNC, kind: "mark" as Kind, msg, role: "mark" },
        ...checked(padded).map((v, i): Cell => ({ v, kind: own(i, padded.length), msg, role: label(i, padded.length) })),
      ];
    });
  }
  const mark = (): Cell => ({ v: scheme === "flag" ? FLAG : 0, kind: "mark", msg: -1, role: "mark" });
  const out: Cell[] = scheme === "flag" ? [mark()] : [];
  messages.forEach((m, i) => {
    out.push(...body(scheme, m, i));
    if (scheme !== "count") out.push(mark());
  });
  return out;
}
/** Fixed frame size of the clocked stream: mark, 4 bytes, check. */
export const SLOT = 7;

/** COBS as in the paper's appendix. */
export function cobs(data: number[]): number[] {
  const out: number[] = [];
  let run: number[] = [];
  const close = () => {
    out.push(run.length + 1, ...run);
    run = [];
  };
  for (const b of data) {
    if (b) run.push(b);
    if (!b || run.length === 254) close();
  }
  close();
  return out;
}

export function uncobs(wire: number[]): number[] | null {
  const out: number[] = [];
  for (let i = 0; i < wire.length; ) {
    const n = wire[i];
    if (!n || i + n > wire.length) return null;
    out.push(...wire.slice(i + 1, i + n));
    i += n;
    if (n < 255 && i < wire.length) out.push(0);
  }
  return out;
}

export function unescape(wire: number[]): number[] | null {
  const out: number[] = [];
  for (let i = 0; i < wire.length; i++) {
    if (wire[i] !== ESC) out.push(wire[i]);
    else if (++i < wire.length) out.push(wire[i] ^ 0x20);
    else return null; // an escape right before a flag aborts the frame
  }
  return out;
}

// ---- receiving -------------------------------------------------------------

export interface Segment {
  /** Wire bytes [start, end) that the receiver took for one frame. */
  start: number;
  end: number;
  /** The message, if the check agrees. */
  got: number[] | null;
  /** Bytes the receiver still waits for at the end of the stream. */
  waiting?: number;
}

const accept = (b: number[] | null): number[] | null => (b && b.length > 2 && fcs(b) === GOOD ? b.slice(0, -2) : null);

export function receive(scheme: Exclude<Scheme, "bits">, wire: number[]): Segment[] {
  const out: Segment[] = [];
  if (scheme === "clock") {
    // In step already, and one bad mark is not enough to doubt it.
    for (let i = 0; i + SLOT <= wire.length; i += SLOT) out.push({ start: i, end: i + SLOT, got: accept(wire.slice(i + 1, i + SLOT)) });
    return out;
  }
  if (scheme === "count") {
    for (let i = 0; i < wire.length; ) {
      const end = i + 1 + wire[i] + 2;
      if (end > wire.length) {
        out.push({ start: i, end: wire.length, got: null, waiting: end - wire.length });
        break;
      }
      out.push({ start: i, end, got: accept(wire.slice(i + 1, end)) });
      i = end;
    }
    return out;
  }
  const mark = scheme === "flag" ? FLAG : 0;
  let start = 0;
  wire.forEach((v, i) => {
    if (v !== mark) return;
    if (i > start) out.push({ start, end: i, got: accept((scheme === "flag" ? unescape : uncobs)(wire.slice(start, i))) });
    start = i + 1;
  });
  if (start < wire.length) out.push({ start, end: wire.length, got: null, waiting: 0 });
  return out;
}

// ---- bits ------------------------------------------------------------------

const lsb = (b: number): number[] => Array.from({ length: 8 }, (_, k) => (b >> k) & 1);

export function stuff(bits: number[]): number[] {
  const out: number[] = [];
  let ones = 0;
  for (const b of bits) {
    out.push(b);
    ones = b ? ones + 1 : 0;
    if (ones === 5) {
      out.push(0);
      ones = 0;
    }
  }
  return out;
}

export function sendBits(messages: Message[] = MESSAGES): number[] {
  const flag = lsb(FLAG);
  return [...flag, ...messages.flatMap((m) => [...stuff(checked(m.bytes).flatMap(lsb)), ...flag])];
}

/** One bit at a time, as the hardware does: five 1s, then the next bit decides. */
export function receiveBits(wire: number[]): number[][] {
  const got: number[][] = [];
  let ones = 0;
  let open = false;
  let bits: number[] = [];
  const end = () => {
    // The flag's first seven bits were taken for data until now.
    const own = bits.slice(0, -6);
    if (open && own.length && own.length % 8 === 0) {
      const bytes: number[] = [];
      for (let i = 0; i < own.length; i += 8) bytes.push(own.slice(i, i + 8).reduce((s, b, k) => s | (b << k), 0));
      const ok = accept(bytes);
      if (ok) got.push(ok);
    }
  };
  for (const b of wire) {
    if (b) {
      ones++;
      if (ones > 6) open = false;
      else if (ones < 6) bits.push(1);
      continue;
    }
    if (ones === 6) {
      end();
      open = true;
      bits = [];
    } else if (ones !== 5) bits.push(0);
    ones = 0;
  }
  return got;
}

// ---- damage ----------------------------------------------------------------

const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/** Which of the sent messages arrive, in order, and what arrives that was never sent. */
export function arrived(got: number[][], sent: number[][]): { ok: boolean[]; forged: number } {
  const ok = sent.map(() => false);
  let from = 0;
  let forged = 0;
  for (const g of got) {
    const at = sent.findIndex((s, i) => i >= from && same(s, g));
    if (at < 0) forged++;
    else {
      ok[at] = true;
      from = at + 1;
    }
  }
  return { ok, forged };
}

export const bytesSent = (scheme: Scheme, m: Message): number[] => (scheme === "clock" ? Array.from({ length: SLOT - 3 }, (_, i) => m.bytes[i] ?? 0) : m.bytes);

export interface Outcome {
  cells: Cell[];
  segments: Segment[];
  ok: boolean[];
  forged: number;
}

/** The stream with one bit of one byte turned over (or none, for at < 0). */
export function flip(scheme: Exclude<Scheme, "bits">, at: number, bit: number, messages: Message[] = MESSAGES): Outcome {
  const cells = send(scheme, messages);
  if (at >= 0) cells[at] = { ...cells[at], v: cells[at].v ^ (1 << bit) };
  const segments = receive(scheme, cells.map((c) => c.v));
  return { cells, segments, ...arrived(segments.flatMap((s) => (s.got ? [s.got] : [])), messages.map((m) => bytesSent(scheme, m))) };
}

/** Which bytes on the wire hold a boundary: a count, or any bit of a mark. */
export function boundaries(scheme: Scheme, messages: Message[]): boolean[] {
  if (scheme !== "bits") return send(scheme, messages).map((c) => c.kind === "mark");
  const out = Array.from({ length: Math.ceil(sendBits(messages).length / 8) }, () => false);
  let at = 0;
  const flag = () => {
    out[at >> 3] = out[(at + 7) >> 3] = true;
    at += 8;
  };
  flag();
  for (const m of messages) {
    at += stuff(checked(m.bytes).flatMap(lsb)).length;
    flag();
  }
  return out;
}

/** For each byte on the wire, the messages lost by the worst of its eight flips. */
export function damage(scheme: Scheme, messages: Message[]): { worst: number[]; forged: number; flips: number; lost: number } {
  const sent = messages.map((m) => bytesSent(scheme, m));
  const missing = (r: { ok: boolean[] }) => r.ok.filter((x) => !x).length;
  const worst: number[] = [];
  let forged = 0;
  let flips = 0;
  let lost = 0;
  const add = (at: number, r: { ok: boolean[]; forged: number }) => {
    const n = missing(r);
    worst[at] = Math.max(worst[at] ?? 0, n);
    forged += r.forged;
    flips++;
    lost += n;
  };
  if (scheme === "bits") {
    const wire = sendBits(messages);
    wire.forEach((b, i) => {
      const w = [...wire];
      w[i] = 1 - b;
      add(i >> 3, arrived(receiveBits(w), sent));
    });
  } else {
    const n = send(scheme, messages).length;
    for (let at = 0; at < n; at++) for (let bit = 0; bit < 8; bit++) add(at, flip(scheme, at, bit, messages));
  }
  return { worst, forged, flips, lost };
}
