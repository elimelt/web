// Markup for the four cuts: a two by two grid of buttons, and the tiles that
// each GPU holds from X down to Z with the messages between them.

import { CUTS, WIDTH, run, type Cut, type Held, type Message, type Pass, type Tile } from "./model.ts";

export interface State { a: Cut; b: Cut; pass: Pass; tried: string[] }
export const OPENING: State = { a: "columns", b: "columns", pass: "forward", tried: ["columns columns"] };

const WORDS: Record<Held, string> = { copy: "copy", slice: "slice", sum: "part of a sum" };
const units = (n: number): string => `${n} unit${n === 1 ? "" : "s"}`;

function tileHtml(t: Tile, gpu: number, top: number): string {
  const m = t.parts[gpu];
  const from = t.held === "slice" ? gpu * m[0].length : 0;
  let cells = "";
  for (const r of m) {
    for (let c = 0; c < t.cols; c++) {
      const v = r[c - from];
      // Size of the number as strength of the ink, on one scale per row of tiles.
      cells += v === undefined ? "<i></i>" : `<i class="fc-on" style="opacity:${(0.16 + 0.84 * Math.min(1, Math.abs(v) / top)).toFixed(2)}"></i>`;
    }
  }
  return `<span class="fc-gpu"><span class="fc-tile fc-${t.held} ${t.cols === WIDTH ? "fc-narrow" : "fc-wide"}">${cells}${t.held === "sum" ? "<b></b>" : ""}</span></span>`;
}

function rowHtml(t: Tile, pass: Pass): string {
  const top = Math.max(...t.parts.flat(2).map(Math.abs));
  const name = pass === "forward" ? t.name : `gradient of ${t.name}`;
  return `<div class="fc-row"><span class="fc-name"><b>${name}</b><span class="fc-held fc-${t.held}">${WORDS[t.held]}</span></span>${t.parts.map((_, i) => tileHtml(t, i, top)).join("")}</div>`;
}

function cutHtml(m: "A" | "B", cut: Cut, pass: Pass): string {
  // The outline is the whole matrix, the filled half what this GPU has.
  const glyph = (i: number) => `<span class="fc-gpu"><i class="fc-cut fc-cut-${m} fc-by-${cut}${i ? " fc-second" : ""}"><i></i></i></span>`;
  const what = pass === "forward" ? `times its half of ${m}` : `times its half of ${m}<sup>T</sup>`;
  return `<div class="fc-row fc-step"><span class="fc-name"><span>${pass === "forward" ? "↓" : "↑"} ${what}</span></span>${glyph(0)}${glyph(1)}</div>`;
}

/** A message between two tiles, or why there is none. */
function messageHtml(m: Message, pass: Pass, cuts = false): string {
  const arrow = pass === "forward" ? "↓" : "↑";
  if (!m.op) return `<p class="fc-message fc-none">${arrow} nothing sent${cuts ? ", each keeps its half" : ""}</p>`;
  return `<p class="fc-message">${arrow} <b>${m.op}</b><span class="fc-units" aria-hidden="true">${"<i></i>".repeat(m.units)}</span>${units(m.units)}</p>`;
}

export function flowHtml(s: State): string {
  const r = run(s.a, s.b, s.pass);
  // Tiles 2k and 2k + 1 are the same matrix before and after a message. If the
  // state doesn't change, it is drawn once.
  const pair = (k: number, between = ""): string => {
    const [over, under] = [r.tiles[2 * k], r.tiles[2 * k + 1]];
    const same = !r.messages[k].op && over.held === under.held;
    const m = messageHtml(r.messages[k], s.pass, !same);
    const row = (t: Tile) => rowHtml(t, s.pass);
    if (between) return row(over) + m + between + row(under);
    if (!same) return row(over) + m + row(under);
    return k === 0 ? row(over) + m : m + row(under);
  };
  const gelu = `<p class="fc-message fc-none">${s.pass === "forward" ? "↓ GeLU" : "↑ times GeLU’s slope"}</p>`;
  return `<div class="fc-row fc-heads"><span class="fc-name"></span><span class="fc-gpu">GPU 1</span><span class="fc-gpu">GPU 2</span></div>${pair(0)}${cutHtml("A", s.a, s.pass)}${pair(1, gelu)}${cutHtml("B", s.b, s.pass)}${pair(2)}`;
}

export function scoreHtml(s: State): string {
  const r = run(s.a, s.b, s.pass);
  const line = `<b>${units(r.units)}</b> in ${r.sends === 1 ? "one message" : `${r.sends} messages`}`;
  if (s.pass === "forward") return `${line}.`;
  return `${line}, ${r.units + run(s.a, s.b, "forward").units} with the forward pass.`;
}

export const answer = (s: State, a: Cut, b: Cut): string => (s.tried.includes(`${a} ${b}`) ? units(run(a, b, s.pass).units) : "?");

export function render(): string {
  const s = OPENING;
  const button = ([a, b]: [Cut, Cut]) => `<td><button type="button" value="${a} ${b}" aria-pressed="${a === s.a && b === s.b}" aria-label="A by ${a}, B by ${b}" disabled>${answer(s, a, b)}</button></td>`;
  const row = (a: Cut) => `<tr><th scope="row">A by ${a}</th>${CUTS.filter((c) => c[0] === a).map(button).join("")}</tr>`;
  const pass = (p: Pass) => `<label><input type="radio" name="pass" value="${p}"${p === s.pass ? " checked" : ""} disabled> ${p}</label>`;
  return `<div class="fc-body"><div class="fc-side"><table class="fc-pick"><thead><tr><td data-part="corner">${s.pass}</td><th scope="col">B by columns</th><th scope="col">B by rows</th></tr></thead><tbody>${row("columns")}${row("rows")}</tbody></table>
<div class="fc-pass" role="group" aria-label="Which pass">${pass("forward")}${pass("backward")}</div>
<p class="fc-score" data-part="score" aria-live="polite">${scoreHtml(s)}</p>
<p class="fc-note">Stronger colour: a larger number. Grey: a GPU’s half of A or&nbsp;B.</p></div>
<div class="fc-flow" data-part="flow">${flowHtml(s)}</div></div>`;
}

