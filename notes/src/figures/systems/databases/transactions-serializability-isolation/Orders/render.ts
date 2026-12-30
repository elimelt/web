// Markup of the twenty orders on seven levels: a row per level, a column per
// order, and the two sessions of the chosen cell underneath.

import { KINDS, LEVELS, NAME, ORDERS, VERSIONS, edges, ending, reason, run, verdict, type Kind, type Verdict } from "./model.ts";
import { heads, transcript } from "./transcript.ts";

export interface State {
  kind: Kind;
  lock: boolean;
  level: number;
  order: number;
}

/** The recorded order that one swap from the safe one gives, at PostgreSQL’s default level. */
export const OPENING: State = { kind: "oncall", lock: false, level: 0, order: ORDERS.indexOf("AABABB") };

const TITLE: Record<Kind, string> = { oncall: "doctors", counter: "counter", transfer: "transfer", booking: "booking" };
const WHAT: Record<Kind, string> = {
  oncall: "Each transaction reads who is on call and takes its own doctor off call if there are two. Wrong: nobody is on call.",
  counter: "Each transaction reads n, adds one in the program and writes the result. Wrong: n has grown by one.",
  transfer: "Alice’s transaction moves 40 from a to b, which hold 50 each. Bob’s adds them up. Wrong: the total isn’t 100.",
  booking: "Each transaction searches for a booking of room 1 at 9 and inserts one if there is none. Wrong: there are two.",
};
export const MARK: Record<Verdict, string> = { right: "·", waited: "○", failed: "!", wrong: "×" };
const MEANS: Record<Verdict, string> = { right: "right", waited: "right, one waited", failed: "one failed, to be retried", wrong: "wrong" };

export const kindsHtml = (state: State): string =>
  KINDS.map((k) => `<button type="button" class="or-kind" data-kind="${k}" aria-pressed="${k === state.kind}" disabled>${TITLE[k]}</button>`).join("");

export const whatHtml = (kind: Kind): string => WHAT[kind];

/** An order as a tiny transcript: Alice's steps on the left, Bob's on the right. */
const glyph = (order: string): string => {
  return `<span class="or-glyph" aria-hidden="true">${[...order].map((w) => `<i class="or-${w}"></i>`).join("")}</span>`;
};

export function gridHtml(state: State): string {
  const cols = ORDERS.map((o, i) => `<span class="or-order${i === state.order ? " or-on" : ""}" data-col="${i}">${glyph(o)}</span>`).join("");
  const rows = LEVELS.map((level, l) => {
    const vs = ORDERS.map((_, o) => verdict(state.kind, run(state.kind, state.lock, level.id, o)));
    const wrong = vs.filter((v) => v === "wrong").length;
    const cells = vs
      .map((v, o) => {
        const here = l === state.level && o === state.order;
        return `<button type="button" class="or-cell or-${v}${o === state.order ? " or-on" : ""}" data-l="${l}" data-o="${o}" tabindex="${here ? 0 : -1}" aria-pressed="${here}" aria-label="${level.db}, ${level.name}, order ${o + 1}: ${MEANS[v]}" disabled>${MARK[v]}</button>`;
      })
      .join("");
    const head = l === 0 || LEVELS[l - 1].db !== level.db ? `<p class="or-db">${level.db}</p>` : "";
    return `${head}<div class="or-row${l === state.level ? " or-here" : ""}"><span class="or-level">${level.name}</span><span class="or-cells">${cells}</span><span class="or-count">${wrong ? `<b>${wrong}</b> wrong` : "none wrong"}</span></div>`;
  }).join("");
  return `<div class="or-row or-top"><span class="or-level">order, top to bottom</span><span class="or-cells">${cols}</span><span class="or-count"></span></div>${rows}`;
}

export const keyHtml = (): string =>
  (["right", "waited", "failed", "wrong"] as Verdict[]).map((v) => `<span><i class="or-cell or-${v}">${MARK[v]}</i> ${MEANS[v]}</span>`).join("");

export function detailHtml(state: State): string {
  const level = LEVELS[state.level];
  const r = run(state.kind, state.lock, level.id, state.order);
  const v = verdict(state.kind, r);
  const why = v !== "failed" ? ` <span class="or-why">${edges(state.kind, r).map((e) => reason(state.kind, e)).join(" ")}</span>` : "";
  return `<p class="or-which">${level.db}, ${level.name}${state.lock ? ", <code>FOR UPDATE</code>" : ""}</p>
<div class="tx-heads">${heads()}</div><ol class="tx">${transcript(state.kind, r)}</ol>
<p class="or-end or-end-${v}"><b>${ending(state.kind, r)}</b>${why}</p>`;
}

export function render(state: State = OPENING): string {
  return `<div class="or-bar"><div class="or-kinds" role="group" aria-label="Program" data-part="kinds">${kindsHtml(state)}</div>
<label class="or-lock"><input type="checkbox" name="lock" disabled> <span>read with <code>FOR UPDATE</code></span></label></div>
<p class="or-what" data-part="what">${whatHtml(state.kind)}</p>
<div class="or-grid" data-part="grid" role="group" aria-label="Twenty orders on seven levels. Arrow keys move.">${gridHtml(state)}</div>
<p class="or-key">${keyHtml()}</p>
<div class="or-detail" data-part="detail" aria-live="polite">${detailHtml(state)}</div>
<p class="or-source">Recorded on PostgreSQL ${VERSIONS.pg.split(" ")[1]} and MySQL ${VERSIONS.mysql.split(" ")[1]}. Order glyphs show ${NAME.A}’s statements on the left and ${NAME.B}’s on the right. PostgreSQL treats read uncommitted as read committed.</p>`;
}
