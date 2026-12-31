// Markup for the figure: the sender's letters, the two directions of the link,
// what the receiver has, and one or two sentences on the current state.

import { TEXT, attack, number, play, reading, start, type Config, type Move, type State } from "./model.ts";

export interface Choice {
  label: string;
  config: Config;
  /** States searched for a configuration without errors, from search.json. */
  states?: number;
}

const ordinal = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];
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

export function verdictHtml(s: State, choice: Choice): string {
  const c = choice.config;
  const b = s.broken;
  if (b?.how === "took") {
    return `<b class="ag-bad">Error.</b> The receiver took a second copy of <b>${TEXT[b.got]}</b>, the ${ordinal[b.got]} frame, for the ${ordinal[b.place]}. Both carry number ${number(b.got, c)}.`;
  }
  if (b?.how === "forgot") {
    const why = c.ackNumbers
      ? `The receiver repeated ACK ${number(b.ack, c)} because nothing new had arrived in order, and the sender took it as the ACK for <b>${TEXT[b.to]}</b>.`
      : `The sender took an ACK for <b>${TEXT[b.ack]}</b> as one for <b>${TEXT[b.to]}</b>.`;
    return `<b class="ag-bad">Error.</b> ${why} It will never send <b>${TEXT[b.lost]}</b> again, and no copy has arrived.`;
  }
  if (choice.states) return `<b class="ag-good">No error is possible.</b> A search of all ${choice.states.toLocaleString("en-US")} states that these buttons can reach found none.`;
  if (s.expected === TEXT.length) return "The whole message has arrived correctly.";
  const { path } = attack(s, c);
  if (!path) return "The rest of the message is too short for an error.";
  return `An error is possible after ${path.length} more move${path.length === 1 ? "" : "s"}.`;
}

const button = (move: Move, label: string, aria: string): string => `<button type="button" name="move" value="${move}" aria-label="${aria}" disabled>${label}</button>`;

/** The 4 by 4 board: for each pair of windows, whether an error is possible. */
export function boardHtml(choices: Choice[], at: number): string {
  const rows = [1, 2, 3, 4]
    .map((receive) => {
      const cells = choices
        .filter((x) => x.config.receive === receive)
        .map((x) => {
          const word = x.states ? "no error is possible" : `an error is possible after ${attack(start(x.config), x.config).path!.length} moves`;
          return `<td><button type="button" name="windows" value="${x.label}" class="${x.states ? "ag-safe" : "ag-broken"}" aria-pressed="${x === choices[at]}" aria-label="Sender’s window ${x.config.send}, receiver’s ${receive}: ${word}" disabled>${x.states ? "✓" : "✕"}</button></td>`;
        })
        .join("");
      return `<tr><th scope="row">${receive}</th>${cells}</tr>`;
    })
    .join("");
  return `<table><thead><tr><th aria-hidden="true"></th>${[1, 2, 3, 4].map((send) => `<th scope="col">${send}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
}

export function render(choices: Choice[], { at, line }: { at: number; line: Move[] }, board = false): string {
  const choice = choices[at];
  const c = choice.config;
  const s = line.reduce((now, move) => play(now, move, c), start(c));
  const p = pictureHtml(s, c);
  const pick = choices.length === 1 ? "" : board
    ? `<div class="ag-board" role="group" aria-label="The two windows, with four different numbers"><p class="ag-axis">Sender’s window →<br>Receiver’s ↓<br>✕: error possible</p><div>${boardHtml(choices, at)}</div></div>`
    : `<div class="ag-choices" role="group" aria-label="Protocol">${choices.map((x, i) => `<button type="button" name="choice" value="${i}" aria-pressed="${i === at}" disabled>${x.label}</button>`).join("")}</div>`;
  const hold = c.overtake;
  return `${pick}<div class="ag-stage">
<div class="ag-end"><b class="ag-name">Sender</b><span class="ag-timer">${button("timer", "Run out its timer", "Run out the sender’s timer")}</span></div>
<ol class="ag-tape" data-part="sender" aria-label="The sender’s frames">${p.sender}</ol>
<div class="ag-lane ag-down"><span class="ag-buttons">${button("frame", "Deliver", "Deliver the first frame")}${button("lose frame", "Lose", "Lose the first frame")}${hold ? button("hold frame", "Hold back", "Hold the first frame back behind the others") : ""}</span><ol data-part="frames" aria-label="Frames on the way, first one first">${p.frames}</ol></div>
<div class="ag-lane ag-up"><span class="ag-buttons">${button("ack", "Deliver", "Deliver the first ACK")}${button("lose ack", "Lose", "Lose the first ACK")}${hold ? button("hold ack", "Hold back", "Hold the first ACK back behind the others") : ""}</span><ol data-part="acks" aria-label="ACKs on the way, first one first">${p.acks}</ol></div>
<div class="ag-end"><b class="ag-name">Receiver</b></div>
<ol class="ag-tape" data-part="receiver" aria-label="What the receiver has">${p.receiver}</ol>
<p class="ag-verdict" data-part="verdict" aria-live="polite">${verdictHtml(s, choice)}</p>
<p class="ag-tools"><button type="button" name="hint" disabled>Next move to an error</button><button type="button" name="undo" disabled>Undo</button><button type="button" name="over" disabled>Start over</button></p>
</div>`;
}
