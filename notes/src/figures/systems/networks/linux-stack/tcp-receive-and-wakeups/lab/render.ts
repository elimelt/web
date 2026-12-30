// Markup for the lab: one row a move, time running down. The page builds the
// opening state once, and client.ts builds the body again after every move.

import { count } from "#lib/format.ts";
import { ARRIVAL, READ, hung, play, start, type Mode, type Move, type State, type Step } from "./model.ts";

/** The server of the listing: it reads once and goes back to sleep. */
export const OPENING = { mode: "edge" as Mode, moves: "awrw" };

/** So many moves are drawn. Earlier ones are counted, and still played. */
export const ROWS = 8;
export const MAX_QUEUE = 12_000;
export const MAX_MOVES = 60;

const MODES: [Mode, string][] = [
  ["level", "EPOLLIN"],
  ["edge", "EPOLLIN | EPOLLET"],
  ["oneshot", "EPOLLIN | EPOLLONESHOT"],
];
const CALL: Record<Move, string> = { a: "", f: "", w: "epoll_wait", r: "read 2,000", d: "read in a loop", m: "EPOLL_CTL_MOD" };

const code = (s: string) => `<code>${s}</code>`;
const waiting = (s: State) => (s.queue ? `${count(s.queue)} bytes` : s.closed && !s.sawEnd ? "the peer’s close" : "nothing");

function queueCell(s: State): string {
  // one block for 1,000 bytes, in threes as they arrive
  const n = s.queue / 1000;
  const x = (i: number) => i * 7 + Math.floor(i / 3) * 2;
  const blocks = n ? `<svg width="${x(n - 1) + 6}" height="14" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<rect x="${x(i)}" width="6" height="14"/>`).join("")}</svg>` : "";
  const end = s.closed ? `<em${s.sawEnd && !s.queue ? ' class="rl-seen"' : ""}>end</em>` : "";
  return `<span class="rl-blocks">${blocks}${end}</span><span class="rl-n">${s.queue || !s.closed ? count(s.queue) : ""}</span>`;
}

function programCell(step: Step, before: State): string {
  const { move, result, after } = step;
  if (move === "a" || move === "f") return result === "-" ? (after.asleep ? `<span class="rl-z">asleep</span>` : "") : `<span class="rl-woke">wakes</span> <span class="rl-got"><i>→</i> EPOLLIN</span>`;
  const call = code(CALL[move]);
  if (result === "x") return `<s>${call}</s> <span class="rl-z">asleep</span>`;
  if (result === "z") return `${call} <span class="rl-z">falls asleep</span>`;
  if (move === "w") return `${call} <span class="rl-got"><i>→</i> EPOLLIN</span>`;
  if (move === "m") return call;
  if (move === "d") return `${call} <span class="rl-got"><i>→</i> ${before.queue ? `${count(before.queue)}, ` : ""}${result.split("+")[1]}</span>`;
  return `${call} <span class="rl-got"><i>→</i> ${result === "0" || result === "EAGAIN" ? result : count(Number(result))}</span>`;
}

export function rows(steps: Step[], mode: Mode): string {
  const first = Math.max(0, steps.length - ROWS);
  const out: string[] = [];
  for (let i = first; i < steps.length; i++) {
    const before = i ? steps[i - 1].after : start(mode);
    const { move, after } = steps[i];
    const net = move === "a" ? `${count(ARRIVAL)} bytes` : move === "f" ? "closes its side" : "";
    const { through } = steps[i];
    out.push(
      `<tr class="${after.asleep ? "rl-asleep" : ""}${i === steps.length - 1 ? " rl-last" : ""}"><td>${net ? `${net}<span class="rl-arrow"> →</span>` : ""}</td><td>${queueCell(after)}</td><td class="${after.listed ? "rl-on" : through ? "rl-through" : ""}"><span class="rl-sr">${after.listed ? "yes" : through ? "on and off" : "no"}</span></td><td>${programCell(steps[i], before)}</td></tr>`,
    );
  }
  while (out.length < ROWS) out.push(`<tr class="rl-empty" aria-hidden="true"><td></td><td></td><td></td><td></td></tr>`);
  return out.join("");
}

/** What the last move did, and why. */
export function readout(steps: Step[], mode: Mode): string {
  if (!steps.length) return "The program is awake, and nothing has arrived.";
  const { move, result, through, after } = steps.at(-1)!;
  const before = steps.at(-2)?.after ?? start(mode);
  const stuck = hung(after) ? ` <b>${after.off ? `Only an ${code("EPOLL_CTL_MOD")} from another thread can end this.` : `Nobody will look at ${after.queue ? "them" : "it"} ${after.closed ? "again, because nothing else can arrive" : "until something else arrives"}.`}</b>` : "";
  if (move === "a" || move === "f") {
    const what = move === "a" ? "The new bytes" : "The close";
    if (result !== "-") return `${what} put the socket on the list, and that woke ${code("epoll_wait")}, which ${through ? "took it off again" : "left it there"} and returned.${before.queue ? ` ${count(before.queue)} bytes had been waiting there all along.` : ""}`;
    if (after.off) return `One-shot has switched the registration off, so ${move === "a" ? "the new bytes put" : "the close puts"} nothing on the list.${after.asleep ? ` The program sleeps beside ${waiting(after)}.` : ""}${stuck}`;
    return before.listed ? `The socket was on the list already, and it can’t be there twice. The next ${code("epoll_wait")} will report ${before.queue || move === "a" ? "all of it" : "it"} as one event.` : `${what} put the socket on the list. The program is awake and hears of it at its next ${code("epoll_wait")}.`;
  }
  if (result === "x") return `The program is asleep in ${code("epoll_wait")} and never gets to this line.${hung(after) ? ` It sleeps beside ${waiting(after)}.` : ""}${stuck}`;
  if (move === "w") {
    if (result !== "z") {
      const did = mode === "level" ? "put it back on the list, to look again next time" : mode === "edge" ? "left it off the list" : "switched the registration off";
      return `${code("epoll_wait")} asked the socket, found something to read, reported it and ${did}.${after.closed && !after.queue && after.sawEnd ? " This goes on at every call until the program closes the socket." : ""}`;
    }
    if (before.listed) return `The socket was on the list, but had nothing to say when it was asked. ${code("epoll_wait")} took it off and sleeps.`;
    if (stuck) return `The list is empty, so ${code("epoll_wait")} asked no one. The program sleeps beside ${waiting(after)}.${stuck}`;
    return `The list is empty and nothing is waiting. The program sleeps until something arrives.`;
  }
  if (move === "m") return `${code("EPOLL_CTL_MOD")} looks at the socket once. ${after.listed ? "There is something to read, so it goes on the list." : "There is nothing to read, so it stays off the list."}`;
  const list = after.listed ? "Reading doesn’t take the socket off the list." : "Reading doesn’t put the socket on the list.";
  if (result === "0" || result.endsWith("+0")) return `${code("read")} returned 0: the peer has closed its side, and the program knows. ${list}`;
  if (move === "d") return `The last ${code("read")} returned ${code("EAGAIN")}, so the program knows that the queue is empty. ${list}`;
  if (result === "EAGAIN") return `The queue is empty, and ${code("read")} says so with ${code("EAGAIN")}. ${list}`;
  return `${code("read")} took ${count(Number(result))} bytes${Number(result) < READ ? `, fewer than the ${count(READ)} it asked for` : ""}${after.queue ? ` and left ${count(after.queue)}` : after.closed ? ". Nothing in that says that the peer has closed its side" : ""}. ${list}`;
}

/** Why a move can't be made now, or "" if it can. */
export function barred(s: State, move: Move, moves: string): string {
  if (moves.length >= MAX_MOVES) return "Undo some moves or start over.";
  if (move === "a" || move === "f") {
    if (s.closed) return "The peer has closed its side and sends no more.";
    if (move === "a" && s.queue >= MAX_QUEUE) return "Enough has arrived. Let the program read.";
    return "";
  }
  return s.asleep ? "The program is asleep." : "";
}

export function body(mode: Mode, moves: string): string {
  const steps = play(mode, moves);
  const now = steps.at(-1)?.after ?? start(mode);
  const button = (m: Move, label: string) => {
    const why = barred(now, m, moves);
    return `<button type="button" value="${m}"${why ? ` aria-disabled="true" title="${why}"` : ""}>${label}</button>`;
  };
  const edit = (v: string, label: string) => `<button type="button" class="rl-edit" value="${v}"${moves ? "" : ' aria-disabled="true"'}>${label}</button>`;
  const hidden = steps.length - ROWS;
  return `<fieldset><legend>Registered for</legend>${MODES.map(([m, label]) => `<label><input type="radio" name="rl-mode" value="${m}"${m === mode ? " checked" : ""} /> ${code(label)}</label>`).join("")}</fieldset>
<table class="rl-score"><thead><tr><th scope="col">Network</th><th scope="col">Bytes in the queue</th><th scope="col">Ready list</th><th scope="col">Program</th></tr></thead><tbody>${rows(steps, mode)}</tbody></table>
<p class="rl-hidden">${hidden > 0 ? `${hidden} earlier move${hidden > 1 ? "s" : ""} not shown` : ""}</p>
<p class="rl-readout${hung(now) ? " rl-hung" : ""}" aria-live="polite">${readout(steps, mode)}</p>
<div class="rl-moves"><span>Network</span><div>${button("a", "3,000 bytes arrive")}${button("f", "Peer closes its side")}</div></div>
<div class="rl-moves"><span>Program</span><div>${button("w", "epoll_wait")}${button("r", "read 2,000")}${button("d", "read in a loop")}${button("m", "EPOLL_CTL_MOD")}</div></div>
<div class="rl-moves"><span></span><div>${edit("undo", "Undo")}${edit("clear", "Start over")}</div></div>`;
}

export const render = (): string => body(OPENING.mode, OPENING.moves);
