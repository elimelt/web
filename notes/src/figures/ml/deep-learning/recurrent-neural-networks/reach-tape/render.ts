// Markup of the tape: the last 51 letters read, and above each how much of the
// gradient at the last letter is left there, in the two trained networks.

import { esc } from "#lib/format.ts";

export const BACK = 50;
export const DECADES = 4;
export const LIMIT = 300;

export interface View {
  text: string;
  /** One value per letter read, 1 at the last. */
  vanilla: number[];
  lstm: number[];
}

/** 0 at the top (everything left), 1 at the bottom of the chart. */
export const depth = (share: number): number => Math.min(1, Math.max(0, -Math.log10(Math.max(share, 1e-300)) / DECADES));

const SUP = [..."⁰¹²³⁴⁵⁶⁷⁸⁹"];
export function share(v: number): string {
  if (v >= 0.001) return v >= 0.1 ? v.toFixed(2) : v.toPrecision(1);
  const e = Math.floor(Math.log10(v) + 1e-9);
  const digit = Math.round(v / 10 ** e);
  const [d, p] = digit === 10 ? [1, e + 1] : [digit, e];
  return `${d} × 10⁻${[...String(-p)].map((c) => SUP[Number(c)]).join("")}`;
}

const line = (values: number[], net: string): string => {
  const seen = values.slice(-BACK - 1);
  const x = (i: number) => BACK - (seen.length - 1 - i) + 0.5;
  return `<polyline class="rt-${net}" fill="none" stroke="${net === "tanh" ? "var(--c-orange)" : "var(--c-blue)"}" points="${seen.map((v, i) => `${x(i)},${(depth(v) * 100).toFixed(2)}`).join(" ")}" />`;
};

const show = (ch: string): string => (ch === " " ? "·" : ch === "\n" ? "↵" : esc(ch));

export function chart(v: View): string {
  const letters = [...v.text].slice(-BACK - 1);
  const rules = [0, 1, 2, 3, 4].map((d) => `<span class="rt-rule" style="top:${(d / DECADES) * 100}%"><b>${["1", "0.1", "0.01", "0.001", "10⁻⁴ or less"][d]}</b></span>`).join("");
  return `<div class="rt-plot">${rules}<svg viewBox="0 0 ${BACK + 1} 100" preserveAspectRatio="none" aria-hidden="true">${line(v.vanilla, "tanh")}${line(v.lstm, "lstm")}</svg></div>
<div class="rt-letters" aria-hidden="true">${Array.from({ length: BACK + 1 }, (_, i) => `<i>${show(letters[i - (BACK + 1 - letters.length)] ?? "")}</i>`).join("")}</div>
<p class="rt-ends"><span>${BACK} back</span>${letters.length < [...v.text].length ? `<span>the last ${BACK + 1} letters</span>` : ""}<span>last letter read</span></p>`;
}

export function readout(v: View): string {
  if (v.vanilla.length < 2) return "The networks need more than one letter.";
  const k = Math.min(BACK, v.vanilla.length - 1);
  const at = (s: number[]) => share(s[s.length - 1 - k]);
  return `Left ${k === 1 ? "1 letter" : `${k} letters`} back: <b class="rt-tanh">${at(v.vanilla)}</b> in the <span class="rt-tanh">tanh network</span>, <b class="rt-lstm">${at(v.lstm)}</b> in the <span class="rt-lstm">LSTM</span>.`;
}

export function render(v: View): string {
  return `<label class="rt-text">Text to read <input name="text" value="${esc(v.text.replaceAll("\n", "↵"))}" maxlength="${LIMIT}" spellcheck="false" autocomplete="off" disabled></label>
<div data-part="chart">${chart(v)}</div>
<p class="rt-read" data-part="readout" aria-live="polite">${readout(v)}</p>`;
}
