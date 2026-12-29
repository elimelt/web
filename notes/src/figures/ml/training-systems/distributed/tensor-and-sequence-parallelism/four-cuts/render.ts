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

function messageHtml(m: Message, pass: Pass): string {
  const arrow = pass === "forward" ? "↓" : "↑";
  if (!m.op) return `<p class="fc-message fc-none">${arrow} nothing sent</p>`;
  return `<p class="fc-message">${arrow} <b>${m.op}</b><span class="fc-units" aria-hidden="true">${"<i></i>".repeat(m.units)}</span>${units(m.units)}</p>`;
}

export function flowHtml(s: State): string {
  const r = run(s.a, s.b, s.pass);
  const t = r.tiles.map((x) => rowHtml(x, s.pass));
  const m = r.messages.map((x) => messageHtml(x, s.pass));
  const arrow = s.pass === "forward" ? "↓ GeLU" : "↑ times GeLU’s slope";
  return `<div class="fc-row fc-heads"><span class="fc-name"></span><span class="fc-gpu">GPU 1</span><span class="fc-gpu">GPU 2</span></div>${t[0]}${m[0]}${t[1]}${cutHtml("A", s.a, s.pass)}${t[2]}${m[1]}<p class="fc-message fc-none">${arrow}</p>${t[3]}${cutHtml("B", s.b, s.pass)}${t[4]}${m[2]}${t[5]}`;
}

export function scoreHtml(s: State): string {
  const r = run(s.a, s.b, s.pass);
  const line = `<b>${units(r.units)}</b> in ${r.sends === 1 ? "one message" : `${r.sends} messages`}`;
  if (s.pass === "forward") return `${line}, forward.`;
  return `${line}, backward. With the forward pass, ${r.units + run(s.a, s.b, "forward").units}.`;
}

export const answer = (s: State, a: Cut, b: Cut): string => (s.tried.includes(`${a} ${b}`) ? units(run(a, b, s.pass).units) : "?");

export function render(): string {
  const s = OPENING;
  const button = ([a, b]: [Cut, Cut]) => `<td><button type="button" value="${a} ${b}" aria-pressed="${a === s.a && b === s.b}" aria-label="A by ${a}, B by ${b}" disabled>${answer(s, a, b)}</button></td>`;
  const row = (a: Cut) => `<tr><th scope="row">A by ${a}</th>${CUTS.filter((c) => c[0] === a).map(button).join("")}</tr>`;
  const pass = (p: Pass) => `<label><input type="radio" name="pass" value="${p}"${p === s.pass ? " checked" : ""} disabled> ${p}</label>`;
  return `<div class="fc-body"><div class="fc-side"><table class="fc-pick"><thead><tr><td></td><th scope="col">B by columns</th><th scope="col">B by rows</th></tr></thead><tbody>${row("columns")}${row("rows")}</tbody></table>
<p class="fc-score" data-part="score" aria-live="polite">${scoreHtml(s)}</p>
<div class="fc-pass" role="group" aria-label="Which pass">${pass("forward")}${pass("backward")}</div>
<p class="fc-note">Stronger colour is a larger number. A unit is what each GPU sends to gather a matrix the size of&nbsp;Z.</p></div>
<div class="fc-flow" data-part="flow">${flowHtml(s)}</div></div>`;
}

