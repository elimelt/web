// Markup of the figure: the rules as a sentence with choices in it, the run
// the search found drawn along time, and what went wrong in it.

import { esc } from "#lib/format.ts";
import { chosen, columns, explain, keyOf, PAXOS, replay, type Rules, type Value } from "./model.ts";
import runs from "./runs.json" with { type: "json" };

export interface Recorded {
  /** Steps of the shortest run that chooses two values, or null if no run does. */
  length: number | null;
  states: number;
  run: string;
}
export const recorded = (r: Rules): Recorded => (runs as Record<string, Recorded>)[keyOf(r)];

export type Mode = "ask" | "all";
/** What holds of the phrases that a state named in the text leaves out. */
export const BASE: Record<Mode, Rules> = { ask: { ...PAXOS, refuse: "nothing" }, all: PAXOS };
/** What the page opens with: in both, rules that look right and aren't. */
export const START: Record<Mode, Rules> = { ask: BASE.ask, all: { ...PAXOS, report: "last" } };

type Options = [value: string, words: string][];
const COUNT = ["no", "one", "two", "three"];
const VALUE: Options = [
  ["any", "any value"],
  ["some", "a value they report"],
  ["highest", "the value of the highest-numbered report"],
];
const REFUSE: Options = [
  ["answered", "nothing numbered below n"],
  ["both", "nothing below n or its last acceptance"],
  ["nothing", "anything"],
];
const REPORT: Options = [
  ["highest", "the highest-numbered proposal"],
  ["last", "the last proposal"],
];
const count = (from: number): Options => COUNT.map((w, i): [string, string] => [String(i), w]).slice(from);

function pick(name: keyof Rules, label: string, options: Options, r: Rules): string {
  const all = options.map(([v, words]) => `<option value="${v}"${String(r[name]) === v ? " selected" : ""}>${esc(words)}</option>`).join("");
  return `<select name="${name}"${name === "wait" || name === "need" ? ' class="rt-count"' : ""} aria-label="${esc(label)}" disabled>${all}</select>`;
}

export function rulesHtml(mode: Mode): string {
  const r = START[mode];
  const value = pick("value", "Value of the proposal", VALUE, r);
  if (mode === "ask") {
    return `Before issuing a proposal, wait for ${pick("wait", "Answers to wait for", count(0), r)} acceptors to say what they have accepted. Give the proposal ${value}. If they report nothing, any value will do.`;
  }
  return `Before issuing proposal <i>n</i>, wait for answers from ${pick("wait", "Answers to wait for", count(1), r)} of the three acceptors. Each reports ${pick("report", "What an acceptor reports", REPORT, r)} it has accepted, and from then on, even after a restart, accepts ${pick("refuse", "What an acceptor still accepts", REFUSE, r)}. Give proposal <i>n</i> ${value}. If they report nothing, any value will do. It is chosen once ${pick("need", "Acceptances that choose a proposal", count(1), r)} acceptors have accepted it.`;
}

const LEFT = 30;
const COL = 36.5;
const W = 360;
const TOP = 15;
const ROW = 31;
const BW = 27;
const BH = 21;
const H = TOP + ROW * 3 + 36;

const box = (cls: string, x: number, y: number, text: string): string =>
  `<g class="${cls}"><rect x="${x - BW / 2}" y="${y - BH / 2}" width="${BW}" height="${BH}" rx="4"/><text x="${x}" y="${y + 4.2}">${text}</text></g>`;

export function runSvg(r: Rules): string {
  const { run: text, length } = recorded(r);
  const run = text.split(" ");
  const states = replay(run, r);
  const end = states[states.length - 1];
  const wrong = length === null ? null : explain(run, r);
  const cols = columns(run);
  const parts: string[] = [];
  const said: string[] = [];
  const x = (c: number): number => LEFT + COL * (c + 0.5);
  const y = (a: number): number => TOP + ROW * (a + 1);
  for (let a = 0; a < 3; a++) parts.push(`<path class="rt-lane" d="M${LEFT} ${y(a)}H${W}"/><text class="rt-name" x="0" y="${y(a) + 4}">A${a + 1}</text>`);

  const ringed = new Set(chosen(end, r.need).map((c) => c.n));
  const won = new Set<number>();
  cols.forEach((c, i) => {
    const v = end.issued[c.n] as Value | "";
    if (c.kind === "i") {
      parts.push(box(`rt-v rt-${v}${wrong?.n === c.n ? " rt-wrong" : ""}`, x(i), TOP, `${c.n}${v}`));
      said.push(`proposal ${c.n} is issued with ${v}`);
      return;
    }
    if (c.kind === "a") parts.push(`<text class="rt-ask" x="${x(i)}" y="${TOP + 4}">${c.n}?</text>`);
    for (const a of c.who) {
      if (c.kind === "a") {
        const m = end.acc[a].answers[c.n];
        const told = m ? `${m}${end.issued[m]}` : "–";
        const guilty = wrong?.n === c.n && (("a" in wrong.why && wrong.why.a === a) || (wrong.why.kind === "late" && wrong.why.who.includes(a)) || (wrong.why.kind === "missed" && wrong.why.asked.includes(a)));
        parts.push(box(`rt-answer${guilty ? " rt-wrong" : ""}`, x(i), y(a), told));
        said.push(`A${a + 1} answers for ${c.n}, reporting ${m ? told : "nothing"}`);
      } else {
        parts.push(box(`rt-v rt-${v}${ringed.has(c.n) ? " rt-chosen" : ""}`, x(i), y(a), `${c.n}${v}`));
        said.push(`A${a + 1} accepts ${c.n}${v}`);
      }
    }
    const now = chosen(states[c.to + 1], r.need).find((k) => k.n === c.n);
    if (c.kind === "c" && now && !won.has(c.n)) {
      won.add(c.n);
      parts.push(`<text class="rt-won rt-${v}" x="${Math.min(x(i), W - 26)}" y="${H - 4}">${v} chosen</text>`);
      said.push(`${v} is chosen`);
    }
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`In order: ${said.join("; ")}.`)}">${parts.join("")}</svg>`;
}

const names = (who: number[]): string => {
  const all = who.map((a) => `A${a + 1}`);
  return all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`;
};

function reason(r: Rules): string {
  const { m, v, n, w, why } = explain(recorded(r).run.split(" "), r);
  const old = `${m}${v}`;
  const now = `${n}${w}`;
  switch (why.kind) {
    case "unasked":
      return `Nobody was asked before ${now} was issued.`;
    case "missed":
      return `${now} went by the answer${why.asked.length > 1 ? "s" : ""} of ${names(why.asked)}, and ${old} was chosen by ${names(why.by)}. No acceptor is in both groups.`;
    case "late":
      return `${names(why.who)} answered for proposal ${n} first and accepted ${old} afterwards, so ${why.who.length > 1 ? "their answers" : "its answer"} had left ${old} out.`;
    case "last":
      return `A${why.a + 1} accepted ${old} and then ${why.told}${w}, which has the lower number, and reported only the later one.`;
    case "ignored":
      return `A${why.a + 1} reported ${why.told}${v}, and the new proposal carried ${w} all the same.`;
    case "lower":
      return `A${why.a + 1} reported ${why.told}${v} and A${why.other + 1} reported ${why.low}${w}. Proposal ${n} took the value of the lower number.`;
  }
}

/** With `told` false, the reason is left for the reader to find. */
export function verdictHtml(r: Rules, told = true): string {
  const { length, states } = recorded(r);
  if (length !== null) return `<b class="rt-bad">Two values are chosen, in ${length} steps.</b>${told ? ` ${reason(r)}` : ""}`;
  const lead = `<b class="rt-good">No run chooses two values.</b> The search went through all ${states.toLocaleString("en-US")} states.`;
  if (r.wait === 3) return `${lead} But when one acceptor is down, a new proposal can't get its answers.`;
  if (r.need === 3) return `${lead} But when one acceptor is down, nothing can be chosen.`;
  return `${lead} Any two acceptors can still choose when the third is down.`;
}

/** Only the signs that the run uses. */
export function keyHtml(r: Rules): string {
  const asked = r.wait ? '<span><i class="rt-k-ask">2?</i> question ahead of proposal 2</span> <span><i class="rt-k-answer">–</i> <i class="rt-k-answer">1x</i> answer: has accepted nothing, or 1x</span> ' : "";
  const wrong = recorded(r).length === null ? "" : ' <span><i class="rt-k-wrong">2y</i> where it goes wrong</span>';
  return `<span>Left to right in time.</span> ${asked}<span><i class="rt-k-v">1x</i> issued (top row) or accepted</span>${wrong}`;
}

export function render(mode: Mode): string {
  const r = START[mode];
  return `<p class="rt-rules">${rulesHtml(mode)}</p>
<div class="rt-run" data-part="run">${runSvg(r)}</div>
<p class="rt-key" data-part="key">${keyHtml(r)}</p>
<p class="rt-verdict" data-part="verdict" aria-live="polite">${verdictHtml(r, false)}</p>`;
}
