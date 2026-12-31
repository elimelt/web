import { SENTENCES } from "../GuessingGame/render.ts";
import { ENOUGH } from "../GuessingGame/model.ts";
import { huffman, type Code } from "./model.ts";

export type Mode = "letters" | "program" | "you";

export const LETTERS = SENTENCES.flatMap((s) => [...(s.given + s.hidden)]);
export const PROGRAM = SENTENCES.flatMap((s) => s.program);

/** Bits across the drawing, the same in every state. */
export const WIDTH = 9;

const name = (s: string | number) => (s === " " ? '<span class="gc-space" role="img" aria-label="space"></span>' : String(s));

export function rowsHtml(code: Code<string | number>): string {
  return code.rows
    .map(
      (r) => `<li class="gc-row"><span class="gc-symbol">${name(r.symbol)}</span><span class="gc-count">${r.count}</span><span class="gc-track">` +
        `<span class="gc-code">${[...r.code].map((b) => `<i>${b}</i>`).join("")}</span>` +
        `<span class="gc-surprise" style="width:${((100 * r.surprise) / WIDTH).toFixed(2)}%" title="${r.surprise.toFixed(2)} bits of surprisal"></span></span></li>`,
    )
    .join("");
}

export function totalHtml(mode: Mode, code: Code<string | number>): string {
  const what = mode === "letters" ? "letters" : "guess counts";
  return `${code.symbols} ${what} take <b>${code.bits.toLocaleString("en-US")} bits</b>. Their total surprisal is <span class="gc-sum">${Math.round(code.floor).toLocaleString("en-US")}</span>.`;
}

export function render(): string {
  const code = huffman<string | number>(LETTERS);
  const choice = (mode: Mode, words: string, more = "") =>
    `<label${more}><input type="radio" name="gc-mode" value="${mode}"${mode === "letters" ? " checked" : ""}${mode === "you" ? " disabled" : ""}> ${words}</label>`;
  return `<fieldset class="gc-choice"><legend>Send the four sentences as</legend>${choice("letters", "letters")}${choice("program", "the program's guess counts")}${choice("you", `your guess counts <small>(after ${ENOUGH} letters)</small>`, ' data-part="yours"')}</fieldset>
<div class="gc-head" aria-hidden="true"><span class="gc-symbol"></span><span class="gc-count">times</span><span>codeword, and <span class="gc-word">surprisal</span> in bits</span></div>
<ul class="gc-rows" data-part="rows">${rowsHtml(code)}</ul>
<p class="gc-total" data-part="total" role="status">${totalHtml("letters", code)}</p>`;
}
