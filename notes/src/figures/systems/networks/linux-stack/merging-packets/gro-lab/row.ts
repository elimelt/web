// The row the reader edits: eight packets in the order they were sent, moved
// about, and a mark where the batch (one poll of the card) ends.

import { type Buffer, type Packet, POLL_ENDS, PSH, receive } from "./model.ts";

export const PACKETS = 8;
export const FULL = 1448;
export const HALF = 724;

export interface Tile {
  /** Place among the eight as sent, from 1. */
  sent: number;
  other: boolean;
  half: boolean;
  push: boolean;
}
export type Row = (Tile | "end")[];

/** "1 2 3 5 4p 6b 7h 8 |": place as sent; b the other connection, h half size, p push flag. */
export function read(text: string): Row {
  return text.split(" ").map((word) =>
    word === "|"
      ? "end"
      : { sent: parseInt(word), other: word.includes("b"), half: word.includes("h"), push: word.includes("p") },
  );
}

export const write = (row: Row): string =>
  row.map((t) => (t === "end" ? "|" : `${t.sent}${t.other ? "b" : ""}${t.half ? "h" : ""}${t.push ? "p" : ""}`)).join(" ");

const isTile = (t: Tile | "end"): t is Tile => t !== "end";

/** What each connection calls its packets, by place as sent: 1, 2, 3 in one, a, b, c in the other. */
export function names(row: Row): Map<number, string> {
  const next = [0, 0], out = new Map<number, string>();
  for (const t of row.filter(isTile).sort((a, b) => a.sent - b.sent)) {
    const i = next[+t.other]++;
    out.set(t.sent, t.other ? String.fromCharCode(97 + i) : String(i + 1));
  }
  return out;
}

/** The packets as the network card has them: each sender numbered its bytes before anything was moved. */
export function arrivals(row: Row): (Packet | null)[] {
  const seq = [1000, 1000], id = [100, 9000], packets = new Map<number, Packet>();
  for (const t of row.filter(isTile).sort((a, b) => a.sent - b.sent)) {
    const flow = +t.other, len = t.half ? HALF : FULL;
    packets.set(t.sent, { flow, seq: seq[flow], len, flags: t.push ? PSH : 0, ack: 5000, id: id[flow]++, ttl: 64, ts: 7 });
    seq[flow] += len;
  }
  return row.map((t) => (t === "end" ? POLL_ENDS : packets.get(t.sent)!));
}

export interface Bar {
  /** Columns of the row, from 0: the buffer's packets, and where it is closed. */
  columns: number[];
  closed: number;
  other: boolean;
  why: string;
}

/** The buffers, in the order they go up, on the columns of the row. */
export function bars(row: Row): Bar[] {
  const at = row.flatMap((t, column) => (t === "end" ? [] : [column]));
  const name = names(row), end = row.indexOf("end");
  const say = (column: number) => name.get((row[column] as Tile).sent)!;
  return receive(arrivals(row)).map((b: Buffer) => {
    const columns = b.packets.map((i) => at[i]), last = columns[columns.length - 1];
    const by = b.by === undefined ? -1 : at[b.by];
    const why = {
      push: () => `${say(last)}: push flag`,
      short: () => `${say(last)} is short`,
      gap: () => `${say(by)} isn’t next`,
      bigger: () => `${say(by)} is larger`,
      poll: () => "the poll ends",
    }[b.why as string]!();
    // Whatever comes after the mark belongs to the next batch, which ends with the row.
    const closed = b.why !== "poll" ? (by < 0 ? last : by) : last < end ? end : row.length;
    return { columns, closed, other: (row[columns[0]] as Tile).other, why };
  });
}

/** Moves the item in one column to another, the rest keeping their order. */
export function move(row: Row, from: number, to: number): Row {
  const out = row.filter((_, i) => i !== from);
  out.splice(to, 0, row[from]);
  return out;
}
