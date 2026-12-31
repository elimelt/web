// Markup for the recorded connection: one line per segment, as the sender saw
// them, a square for each segment on its way, and a sentence about one line.

import { FACTS, LOST, ROWS, type Fact, type Row } from "./model.ts";

const n = (i: number): string => `line ${i + 1}`;
const and = (xs: string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const lines = (is: number[]): string => (is.length === 1 ? n(is[0]) : `lines ${and(is.map((i) => String(i + 1)))}`);
const ORDINAL = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const blocks = (r: Row): string => (r.sack ?? []).map(([a, b]) => `${a}:${b}`).join(" ");

/** What the segment carries, as the list shows it. */
export function text(r: Row): string {
  if (r.flags === "S") return r.sent ? "SYN" : "SYN, ACK 1";
  if (r.flags === "F") return r.sent ? "FIN" : `FIN, ACK ${r.ack}`;
  if (r.end !== undefined && r.end > r.seq!) return r.sent ? `${r.seq}:${r.end}` : `“ok”, ${r.seq}:${r.end}`;
  return `ACK ${r.ack}${r.sack ? ` <span class="ts-sack">has ${blocks(r)}</span>` : ""}`;
}

/** One line in words. */
export function explain(i: number): string {
  const r = ROWS[i];
  const f = FACTS[i];
  switch (f.kind) {
    case "syn":
      return "The client requests a connection. Its initial sequence number is random, and this list shows it as 0.";
    case "synack":
      return "The server accepts and sends a random initial number of its own. ACK 1 means that 0 arrived and 1 is next.";
    case "opened":
      return "The client acknowledges the server's number. The connection is open.";
    case "data": {
      const what = `Bytes ${r.seq} to ${r.end! - 1}`;
      if (f.first !== undefined) {
        const before = f.cause === undefined ? `Nothing arrived for ${Math.round(r.ms - ROWS[i - 1].ms)} ms and a timer expired, so the last segment is sent once more.` : `${cap(n(f.cause))} was the ${ORDINAL[FACTS[f.cause].repeat]} duplicate ACK for ${ROWS[f.cause].ack}.`;
        return `${what} again, first sent on ${n(f.first)}. ${before}`;
      }
      if (f.lost) {
        const stuck = FACTS.flatMap((g, k) => (g.kind === "repeat" && ROWS[k].ack === r.seq ? [k] : []));
        return `<b>Lost.</b> ${what}. ${stuck.length ? `From ${n(stuck[0])} on, the server reports later bytes and still asks for ${r.seq}.` : `No data was sent after them, so no ACK shows the loss.`}`;
      }
      const why = f.cause === 1 ? "The first window of 4 segments may leave before any ACK for data arrives." : `Released by ${n(f.cause!)}.`;
      return `${what}. ${why} ${cap(n(f.report!))} reports that they arrived.`;
    }
    case "ack":
      if (f.news.some((k) => FACTS[k].first !== undefined && FACTS[k].cause !== undefined)) return `The missing segment has arrived, so the number jumps to ${r.ack}.`;
      return `Everything before ${r.ack} has arrived.${f.frees.length ? ` That makes room for one segment, and the window also grows by one: ${lines(f.frees)}.` : ""}`;
    case "repeat": {
      const resent = FACTS.findIndex((g) => g.first !== undefined && g.cause !== undefined);
      const unsent = FACTS.some((g, k) => k > i && g.kind === "data" && g.first === undefined);
      const more =
        f.frees[0] === resent ? ` This is the third duplicate, so the sender sends ${r.ack} again on ${n(resent)}.`
        : i < resent ? (f.frees.length ? ` The sender may replace what has arrived: ${lines(f.frees)}.` : " There is room for one more, but Linux may wait a millisecond to send two together.")
        : f.frees.length ? ` The window is shrinking to 4, so the sender replaces about every second one: ${lines(f.frees)}.`
        : unsent ? " The window is shrinking to 4, so nothing is sent for this one."
        : " There is nothing new left to send.";
      return `Duplicate ACK for ${r.ack}. ${cap(lines(f.news))} arrived, out of order.${more}`;
    }
    case "reply":
      return "The server has read all 17,000 bytes and replies with two bytes.";
    case "thanks":
      return "The client acknowledges the two bytes.";
    case "fin":
      return "The client has nothing more to send. A FIN uses up a sequence number like a byte, so the server answers with 17002.";
    case "finack":
      return "The server acknowledges the client's FIN and closes its own direction in the same segment.";
    case "last":
      return "The last ACK. The client gets no report of its arrival, so it keeps the connection for a while in TIME-WAIT.";
  }
}
const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);

/** Lines to mark while line i is picked, with the word that ties them to it. */
export function ties(i: number): Map<number, string> {
  const f: Fact = FACTS[i];
  const t = new Map<number, string>();
  if (f.kind === "repeat" || f.kind === "ack") {
    for (const k of f.news) t.set(k, "arrived");
    for (const k of f.frees) t.set(k, "released");
  }
  if (f.kind === "data") {
    if (f.cause !== undefined && f.cause !== 1) t.set(f.cause, "released it");
    if (f.report !== undefined) t.set(f.report, "reports it");
    if (f.again !== undefined) t.set(f.again, "sent again");
    if (f.first !== undefined) t.set(f.first, "first copy");
  }
  return t;
}

const squares = (k: number): string => `<span class="ts-out" role="img" aria-label="${k} in flight">${"<i></i>".repeat(k)}</span>`;

export function row(i: number, live = true): string {
  const r = ROWS[i];
  const from = `${r.sent ? "ts-sent" : "ts-got"}${live && FACTS[i].lost ? " ts-lost" : ""}`;
  const gap = i && r.ms - ROWS[i - 1].ms > 200 ? ` data-gap="${Math.round(r.ms - ROWS[i - 1].ms)} ms without a segment"` : "";
  return `<li class="${from}"${live ? ` role="option" aria-selected="false" id="ts-${i + 1}"` : ""} data-row="${i}"${gap}><span class="ts-n">${i + 1}</span><span class="ts-ms">${r.ms.toFixed(1)}</span><span class="ts-what"><span class="ts-dir" aria-label="${r.sent ? "sent" : "received"}">${r.sent ? "→" : "←"}</span> ${text(r)}</span>${live ? squares(FACTS[i].out) : ""}<span class="ts-tie"></span></li>`;
}

export function render(): string {
  return `<div class="ts-head" aria-hidden="true"><span></span><span>ms</span><span>→ sent &nbsp;← received</span><span>in flight</span></div>
<ol class="ts-rows" data-part="rows" role="listbox" aria-label="Segments the client sent and received">${ROWS.map((_, i) => row(i)).join("")}</ol>
<p class="ts-say" data-part="say" aria-live="polite">Lines ${and(LOST.map((i) => String(i + 1)))} were lost. Select a line to read what it is and mark the lines related to it.</p>`;
}
