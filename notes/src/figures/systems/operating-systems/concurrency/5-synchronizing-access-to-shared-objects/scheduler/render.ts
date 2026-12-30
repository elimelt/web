// Markup for the scheduler game: the code with a badge where each thread stands, the threads to run, and
// what has happened so far.

import { esc } from "#lib/format.ts";
import { THREADS, count, ending, every, fn, play, program, start, type Fn, type Move, type State, type Thread, type Version } from "./model.ts";

const GOAL: Record<Version, string> = {
  if: "Make <code>take</code> return an item that another thread already has.",
  while: "Try to make <code>take</code> return an item that another thread already has.",
  split: "Leave a thread asleep with nobody to wake it.",
  bell: "Leave two threads asleep with nobody to wake them.",
  broadcast: "Try to leave two threads asleep with nobody to wake them.",
};

const token = (n: number, wrong = false): string => `<i class="sg-item${wrong ? " sg-wrong" : ""}">${n}</i>`;

export function codeHtml(v: Version, s: State, last?: Move): string {
  // What differs from the version before it is marked, except the wrong word itself.
  const base = program(v === "while" ? "if" : v === "if" ? "if" : "while");
  const code = program(v);
  const part = (f: Fn) =>
    code[f]
      .map((line, i) => {
        const ran = !!last && fn(last.who) === f && last.ran.includes(i);
        const here = THREADS.map((w) => {
          const t = s.t[w];
          if (fn(w) !== f) return "";
          const on = t.state !== "done" && t.pc === i;
          return `<b class="sg-at${on ? ` sg-${t.state}` : ""}">${on ? w : ""}</b>`;
        }).join("");
        const changed = !base[f].some((l) => l.text === line.text) && line.text !== "  }";
        return `<div class="sg-line${ran ? " sg-ran" : ""}"><span class="sg-gutter">${here}</span><code>${changed ? line.text.replace(/^(\s*)(.*)$/, (_, a, b) => `${a}<mark>${esc(b)}</mark>`) : esc(line.text)}</code></div>`;
      })
      .join("");
  return `<div class="sg-fn">${part("put")}</div><div class="sg-fn">${part("take")}</div>`;
}

/** What a thread is about to do, for its button. */
export function nowText(v: Version, s: State, w: Thread): string {
  const t = s.t[w];
  if (t.state === "done") return "finished";
  const line = program(v)[fn(w)][t.pc];
  if (t.state === "asleep") return `asleep until <code>${line.bell}</code>`;
  if (line.op === "enter") return w === "P" ? `calls <code>put(${t.items[0]})</code>` : "calls <code>take()</code>";
  if (line.op === "sleep") return "about to sleep";
  return "awake, wants the lock";
}

export function itemsHtml(w: Thread, s: State, last?: Move): string {
  return s.t[w].items.map((n) => token(n, !!last?.wrong && last.who === w)).join("");
}

export const slotHtml = (s: State): string => (count(s) > 0 ? token(s.slot) : "");

export function moveText(v: Version, m: Move): string {
  const woke = m.woke.length ? `, wakes ${m.woke.join(" and ")}` : "";
  if (m.did === "puts") return `${m.who} puts ${m.item}${woke || (v === "split" ? ", nobody to wake" : "")}`;
  if (m.did === "takes") return `${m.who} takes ${m.item}${m.wrong ? " again" : woke}`;
  if (m.did === "unlocks") return `${m.who} finds it empty, unlocks`;
  return m.looked ? `${m.who} finds it ${m.who === "P" ? "full" : "empty"}, sleeps` : `${m.who} sleeps`;
}

export function movesHtml(v: Version, moves: Move[]): string {
  return moves.map((m) => `<li${m.wrong ? ' class="sg-bad"' : ""}>${moveText(v, m)}</li>`).join("");
}

export function sayHtml(v: Version, moves: Move[]): string {
  const last = moves.at(-1);
  const s = last?.after ?? start();
  const end = ending(s, last);
  const n = moves.length;
  if (end === "wrong") {
    const other = THREADS.find((w) => w !== "P" && w !== last!.who && s.t[w].items.includes(last!.item));
    return `<span class="sg-bad">${other} already has item ${last!.item}.</span> The queue is broken, in ${n} moves.`;
  }
  if (end === "stuck") {
    const who = THREADS.filter((w) => s.t[w].state === "asleep");
    const names = who.length > 1 ? `${who.slice(0, -1).join(", ")} and ${who.at(-1)} are` : `${who[0]} is`;
    const why = count(s) > 0 ? `item ${s.slot} is waiting in the queue` : "the queue has room";
    return `<span class="sg-bad">${names} asleep for good,</span> and ${why}. ${n} moves.`;
  }
  const { orders, bad } = every(v);
  if (end === "well") return `Every item went to one thread. ${bad ? `${orders - bad} of the ${orders} possible orders end well, and ${bad} don’t.` : `So do all ${orders} possible orders.`}`;
  if (!n) return `${GOAL[v]}${bad ? "" : ` All ${orders} orders have been tried, and none does.`}`;
  return GOAL[v];
}

export function render(v: Version, who: Thread[] = []): string {
  const moves = play(v, who);
  const last = moves.at(-1);
  const s = last?.after ?? start();
  const thread = (w: Thread) =>
    `<button type="button" class="sg-thread" data-thread="${w}"${s.t[w].state === "ready" ? "" : ' aria-disabled="true"'} disabled><b class="sg-at sg-${s.t[w].state}">${w}</b><span class="sg-now">${nowText(v, s, w)}</span><span class="sg-items">${itemsHtml(w, s, last)}</span></button>`;
  return `<div class="sg-code" data-part="code" tabindex="0" role="region" aria-label="The code, with each thread’s place in it">${codeHtml(v, s, last)}</div>
<div class="sg-play"><p class="sg-ask">Who runs next?</p>
<div class="sg-threads">${THREADS.map(thread).join("")}</div>
<p class="sg-queue">In the queue <span class="sg-slot" data-part="slot">${slotHtml(s)}</span></p>
<p class="sg-say" data-part="say" aria-live="polite">${sayHtml(v, moves)}</p>
<ol class="sg-moves" data-part="moves">${movesHtml(v, moves)}</ol>
<p class="sg-back"><button type="button" name="back" disabled>take back</button> <button type="button" name="again" disabled>start over</button></p></div>`;
}
