// Markup for the game: the sender's letters, the two directions of the link,
// what the receiver has, and one sentence on where the game stands.

import { TEXT, attack, number, reading, start, type Config, type Move, type State } from "./model.ts";

export interface Choice {
  label: string;
  config: Config;
  /** States searched for a configuration that can't be broken, from search.json. */
  states?: number;
}

const ordinal = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];
const say = (n: number): string => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][n] ?? String(n);
const tag = (place: number, c: Config): string => (c.numbers > 1 ? `<small>${number(place, c)}</small>` : "");

function senderCells(s: State, c: Config): string {
  return TEXT.map((x, i) => {
    const state = i < s.base ? "done" : i < s.next ? "out" : "todo";
    const inWindow = i >= s.base && i < s.base + c.send;
    return `<li class="ag-${state}${inWindow ? " ag-window" : ""}">${x}${tag(i, c)}</li>`;
  }).join("");
}

function receiverCells(s: State, c: Config): string {
  const has = new Map(reading(s).map((r) => [r.place, r]));
  return TEXT.map((_, i) => {
    const r = has.get(i);
    const wrong = r && r.frame !== i;
    const lost = s.broken?.how === "forgot" && i === s.broken.lost;
    const inWindow = i >= s.expected && i < s.expected + c.receive;
    const state = wrong ? "wrong" : lost ? "lost" : !r ? "todo" : r.held ? "held" : "done";
    return `<li class="ag-${state}${inWindow ? " ag-window" : ""}">${r ? TEXT[r.frame] : lost ? "✕" : "&nbsp;"}${tag(i, c)}</li>`;
  }).join("");
}

const frameChip = (place: number, c: Config): string => `<li class="ag-frame">${TEXT[place]}${tag(place, c)}</li>`;
const ackChip = (place: number, c: Config): string => `<li class="ag-ack">ACK${c.ackNumbers && c.numbers > 1 ? ` ${number(place, c)}` : ""}</li>`;

export function pictureHtml(s: State, c: Config): Record<"sender" | "receiver" | "frames" | "acks", string> {
  return {
    sender: senderCells(s, c),
    receiver: receiverCells(s, c),
    frames: s.frames.map((p) => frameChip(p, c)).join("") || '<li class="ag-empty">nothing on the way</li>',
    acks: s.acks.map((p) => ackChip(p, c)).join("") || '<li class="ag-empty">nothing on the way</li>',
  };
}

/** `told`: the reader has asked for the answer, or found it. Until then the figure keeps it to itself. */
export function verdictHtml(s: State, choice: Choice, told = true): string {
  const c = choice.config;
  const b = s.broken;
  if (b?.how === "took") {
    return `<b class="ag-bad">Broken.</b> The receiver took a second copy of <b>${TEXT[b.got]}</b>, the ${ordinal[b.got]} frame, for the ${ordinal[b.place]}. Both carry number ${number(b.got, c)}.`;
  }
  if (b?.how === "forgot") {
    const why = c.ackNumbers
      ? `The receiver repeated ACK ${number(b.ack, c)} to say “nothing new”, and the sender read it as the ACK for <b>${TEXT[b.to]}</b>.`
      : `The sender took an ACK for <b>${TEXT[b.ack]}</b> as one for <b>${TEXT[b.to]}</b>.`;
    return `<b class="ag-bad">Broken.</b> ${why} It will never send <b>${TEXT[b.lost]}</b> again, and no copy got through.`;
  }
  if (!told && s.expected < TEXT.length) return `Is there a way to break windows of ${c.send} and ${c.receive}? Try it, or ask for the next move.`;
  if (choice.states) return `<b class="ag-good">You can’t break this one.</b> A search of all ${choice.states.toLocaleString("en-US")} situations that you could bring about found no wrong data in any.`;
  if (s.expected === TEXT.length) return "The whole message has arrived as it was sent. Undo a move, or start over.";
  const { path } = attack(s, c);
  if (!path) return "The message is too short to break it from here. Undo a move, or start over.";
  return `You can break this in ${say(path.length)} more move${path.length === 1 ? "" : "s"}.`;
}

const button = (move: Move, label: string, aria: string): string => `<button type="button" name="move" value="${move}" aria-label="${aria}" disabled>${label}</button>`;

export function boardHtml(tried: (number | null | undefined)[][], send: number, receive: number): string {
  const head = tried[0].map((_, i) => `<th scope="col">${i + 1}</th>`).join("");
  const rows = tried
    .map((row, r) => {
      const cells = row
        .map((v, s) => {
          const on = s + 1 === send && r + 1 === receive;
          const text = v === undefined ? "?" : v === null ? "✓" : "✕";
          const word = v === undefined ? "not tried" : v === null ? "can’t be broken" : `breaks in ${v} moves`;
          return `<td><button type="button" name="windows" value="${s + 1},${r + 1}" class="${v === undefined ? "ag-new" : v === null ? "ag-safe" : "ag-broken"}" aria-pressed="${on}" aria-label="Sender’s window ${s + 1}, receiver’s ${r + 1}: ${word}" disabled>${text}</button></td>`;
        })
        .join("");
      return `<tr><th scope="row">${r + 1}</th>${cells}</tr>`;
    })
    .join("");
  return `<table><thead><tr><th aria-hidden="true"></th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

export function render(choices: Choice[], at: number, board = false): string {
  const choice = choices[at];
  const c = choice.config;
  const s = start(c);
  const p = pictureHtml(s, c);
  const pick = choices.length === 1 ? "" : board
    ? `<div class="ag-board" role="group" aria-label="The two windows, with four different numbers"><p class="ag-axis">Sender’s window →<br>Receiver’s ↓</p><div data-part="board">${boardHtml(emptyBoard(), c.send, c.receive)}</div></div>`
    : `<div class="ag-choices" role="group" aria-label="Protocol">${choices.map((x, i) => `<button type="button" name="choice" value="${i}" aria-pressed="${i === at}" disabled>${x.label}</button>`).join("")}</div>`;
  const hold = c.overtake;
  return `${pick}<div class="ag-stage">
<div class="ag-end"><b class="ag-name">Sender</b><span class="ag-timer">${button("timer", "Run out its timer", "Run out the sender’s timer")}</span></div>
<ol class="ag-tape" data-part="sender" aria-label="The sender’s frames">${p.sender}</ol>
<div class="ag-lane ag-down"><span class="ag-buttons">${button("frame", "Deliver", "Deliver the first frame")}${button("lose frame", "Lose", "Lose the first frame")}${hold ? button("hold frame", "Hold back", "Hold the first frame back behind the others") : ""}</span><ol data-part="frames" aria-label="Frames on the way, first one first">${p.frames}</ol></div>
<div class="ag-lane ag-up"><span class="ag-buttons">${button("ack", "Deliver", "Deliver the first ACK")}${button("lose ack", "Lose", "Lose the first ACK")}${hold ? button("hold ack", "Hold back", "Hold the first ACK back behind the others") : ""}</span><ol data-part="acks" aria-label="ACKs on the way, first one first">${p.acks}</ol></div>
<div class="ag-end"><b class="ag-name">Receiver</b></div>
<ol class="ag-tape" data-part="receiver" aria-label="What the receiver has">${p.receiver}</ol>
<p class="ag-verdict" data-part="verdict" aria-live="polite">${verdictHtml(s, choice, !board)}</p>
<p class="ag-tools"><button type="button" name="hint" disabled>Make the next move for me</button><button type="button" name="undo" disabled>Undo</button><button type="button" name="over" disabled>Start over</button></p>
</div>`;
}

/** The 4 by 4 board as the page opens. Then a pair is a number of moves, or null if it can't be broken. */
export const emptyBoard = (): (number | null | undefined)[][] => [0, 1, 2, 3].map(() => [undefined, undefined, undefined, undefined]);
