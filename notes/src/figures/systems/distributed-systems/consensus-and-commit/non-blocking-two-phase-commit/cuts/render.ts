// Markup for the map of cuts. A column is a moment, a pair of rows is a way
// to cut the network, and each cell holds what the two sides go on to do.

import { PHASES, SIDES, list, moments, other, split, waits, type Kind, type Moment, type Msg, type Outcome, type Proto } from "./model.ts";

export const PROTOS: Proto[] = ["2pc", "3pc", "paxos"];
const NAMES: { [p in Proto]: string } = { "2pc": "Two-phase", "3pc": "Three-phase", paxos: "Paxos Commit" };
const HEADS: { [k in Kind]: string } = { ask: "asked", yes: "votes", vote: "votes, to each database", stored: "stored", ready: "get ready", ack: "ready", commit: "commit" };

export interface Pick {
  proto: Proto;
  column: number;
  row: number;
}
export const FIRST: Pick = { proto: "3pc", column: 6, row: SIDES.indexOf("KA") };

const said = ({ from, to, kind }: Msg): string =>
  ({
    ask: `K’s request reached ${to}`,
    yes: `${from}’s vote reached K`,
    vote: `${from}’s vote reached ${to}`,
    stored: `${from} told K that it holds all three votes`,
    ready: `K told ${to} to get ready`,
    ack: `${from} told K that it is ready`,
    commit: `K told ${to} to commit`,
  })[kind];

const DOES: { [o in Outcome]: [string, string] } = { commit: ["commits", "commit"], abort: ["aborts", "abort"], wait: ["has to wait", "have to wait"] };
const does = (side: string, o: Outcome): string => `${list(side)} ${DOES[o][side.length === 1 ? 0 : 1]}`;
const apart = (side: string): string => [...side].join(" ");

export function gridHtml(p: Pick, all: Moment[], live: boolean): string {
  const spans = PHASES[p.proto].map((kind) => [kind, all.filter((m) => m.last?.kind === kind).length] as const);
  const head = `<div class="cc-row cc-head"><span class="cc-side"></span><span class="cc-start"></span>${spans.map(([kind, n]) => `<span style="grid-column: span ${n}">${HEADS[kind]}</span>`).join("")}</div>`;
  const rows = SIDES.map((side, row) => {
    const cells = all.map((m, column) => {
      const [k, rest] = m.cuts[row];
      const here = row === p.row && column === p.column;
      const mark = split(m.cuts[row]) ? " cc-split" : "";
      const label = `${m.last ? `After ${said(m.last)}` : "At the start"}: ${does(side, k.outcome)}, ${does(other(side), rest.outcome)}`;
      return `<button type="button" class="cc-cell${mark}" data-at="${column} ${row}" aria-pressed="${here}" tabindex="${here ? 0 : -1}" aria-label="${label}"${live ? "" : " disabled"}><i class="cc-${k.outcome}"></i><i class="cc-${rest.outcome}"></i></button>`;
    });
    return `<div class="cc-row"><span class="cc-side"><span>${apart(side)}</span><span>${apart(other(side))}</span></span>${cells.join("")}</div>`;
  });
  return head + rows.join("");
}

export function detailHtml(p: Pick, all: Moment[]): string {
  const m = all[p.column];
  const side = SIDES[p.row];
  const [k, rest] = m.cuts[p.row];
  const say = (names: string, s: { outcome: Outcome; why: string }) => `<p><i class="cc-${s.outcome}"></i><span><b>${does(names, s.outcome)}</b>: ${s.why}</span></p>`;
  return `<p class="cc-when">${m.last ? `Cut just after ${said(m.last)}` : "Cut before anything arrives"}.</p>${say(side, k)}${say(other(side), rest)}`;
}

export function tallyHtml(all: Moment[]): string {
  const cells = all.flatMap((m) => m.cuts);
  const a = cells.filter(split).length;
  const b = cells.filter(waits).length;
  const two = a ? `${a} end in two answers` : "none ends in two answers";
  return `From one column to the next, one more message arrives, A’s before B’s before C’s. Of these ${cells.length} cuts, ${two}. ${b ? `In ${b} of them a side has to wait.` : "Nobody ever waits."}`;
}

export function render(): string {
  const all = moments(FIRST.proto);
  return `<div class="cc-protos" role="radiogroup" aria-label="Protocol">${PROTOS.map((p) => `<label><input type="radio" name="cc-proto" value="${p}"${p === FIRST.proto ? " checked" : ""} disabled> ${NAMES[p]}</label>`).join("")}</div>
<p class="cc-key"><span><i class="cc-commit"></i> commits</span><span><i class="cc-abort"></i> aborts</span><span><i class="cc-wait"></i> has to wait</span><span><i class="cc-both"></i> two answers</span></p>
<div class="cc-grid" data-part="grid">${gridHtml(FIRST, all, false)}</div>
<div class="cc-detail" data-part="detail" aria-live="polite">${detailHtml(FIRST, all)}</div>
<p class="cc-tally" data-part="tally">${tallyHtml(all)}</p>`;
}
