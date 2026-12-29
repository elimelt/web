// The recorded connection, and what each line of it means to the sender: which
// earlier line let it go, and which later line reports it.

import data from "./data.json" with { type: "json" };

export interface Row {
  ms: number;
  sent: boolean;
  /** S, F or nothing. */
  flags: string;
  /** First byte, and the one after the last. */
  seq?: number;
  end?: number;
  ack?: number;
  /** Blocks that arrived above the ACK, last byte exclusive. */
  sack?: number[][];
}

export type Kind = "syn" | "synack" | "opened" | "data" | "ack" | "repeat" | "reply" | "thanks" | "fin" | "finack" | "last";

export interface Fact {
  kind: Kind;
  /** The received line that let this one go. */
  cause?: number;
  /** For data: the line that first reports it, unless it was lost. */
  report?: number;
  /** For data sent twice: the other time. */
  again?: number;
  first?: number;
  lost?: boolean;
  /** For an ACK: the data it reports for the first time, and what it let go. */
  news: number[];
  frees: number[];
  /** For a repeated ACK: how many times this number has been repeated. */
  repeat: number;
  /** Segments sent and not yet reported to have arrived, after this line. */
  out: number;
}

export const ROWS = data as Row[];
/** A line sent within this many ms of a received one was let go by it. */
export const SOON = 1;

const hasData = (r: Row): boolean => r.end !== undefined && r.end > r.seq!;
const covers = (a: Row, r: Row): boolean => a.ack! >= r.end! || (a.sack ?? []).some(([from, to]) => from <= r.seq! && r.end! <= to);

export function read(rows: Row[]): Fact[] {
  const facts: Fact[] = rows.map(() => ({ kind: "ack", news: [], frees: [], repeat: 0, out: 0 }));
  const reported = new Set<number>();
  let highest = 0;
  let lastAck = 0;
  let received = -1;
  rows.forEach((r, i) => {
    const f = facts[i];
    if (r.sent) {
      if (r.flags === "S") f.kind = "syn";
      else if (r.flags === "F") f.kind = "fin";
      else if (hasData(r)) f.kind = "data";
      else f.kind = rows[received]?.flags === "S" ? "opened" : rows[received]?.flags === "F" ? "last" : "thanks";
      if (received >= 0 && r.ms - rows[received].ms <= SOON) {
        f.cause = received;
        facts[received].frees.push(i);
      }
      if (f.kind === "data") {
        const first = rows.findIndex((x) => x.sent && hasData(x) && x.seq === r.seq);
        if (first < i) {
          f.first = first;
          facts[first].again = i;
          // It was needed: nothing had reported the first copy.
          facts[first].lost = !reported.has(r.seq!);
        }
        highest = Math.max(highest, r.end!);
      }
    } else {
      received = i;
      if (r.flags === "S") f.kind = "synack";
      else if (r.flags === "F") f.kind = "finack";
      else if (hasData(r)) f.kind = "reply";
      else if (r.ack === lastAck) {
        f.kind = "repeat";
        f.repeat = facts[i - 1 - [...rows.slice(0, i)].reverse().findIndex((x) => !x.sent)].repeat + 1;
      }
      lastAck = r.ack ?? lastAck;
      for (let j = 0; j < i; j++) {
        const d = rows[j];
        if (!d.sent || !hasData(d) || reported.has(d.seq!) || !covers(r, d)) continue;
        // Reported once, by the copy that arrived: the latest one sent.
        const copy = rows.findLastIndex((x, k) => k < i && x.sent && hasData(x) && x.seq === d.seq);
        facts[copy].report = i;
        f.news.push(copy);
        reported.add(d.seq!);
      }
    }
    const sent = new Set(rows.slice(0, i + 1).filter((x) => x.sent && hasData(x)).map((x) => x.seq!));
    f.out = [...sent].filter((s) => !reported.has(s)).length;
  });
  return facts;
}

export const FACTS = read(ROWS);
/** The first line, from 0, of each segment that never arrived. */
export const LOST = FACTS.flatMap((f, i) => (f.lost ? [i] : []));
