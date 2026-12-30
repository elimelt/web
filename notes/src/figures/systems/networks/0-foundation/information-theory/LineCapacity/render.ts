import { STEPS, WIDTH, line } from "./model.ts";

/** The drawing's scale, the same in every state. */
export const ACROSS = 2 * WIDTH * STEPS[STEPS.length - 1];
export const UP = 7;

const int = (x: number) => Math.round(x).toLocaleString("en-US");
const size = (power: number, width: number) => {
  const l = line(power, width);
  return `width:${((100 * l.values) / ACROSS).toFixed(2)}%;height:${((100 * l.each) / UP).toFixed(2)}%`;
};

export function plotHtml(power: number, width: number): string {
  const l = line(power, width), moved = power > 1 || width > 1;
  return `<span class="lc-plot"><span class="lc-each" style="bottom:${((100 * l.each) / UP).toFixed(2)}%">${l.each.toFixed(2)} bits<br>in each</span><span class="lc-area" style="${size(power, width)}"></span>${moved ? `<span class="lc-before" style="${size(1, 1)}"></span>` : ""}</span>
<span class="lc-values">${int(l.values)} values a second</span>`;
}

export function totalHtml(power: number, width: number): string {
  const l = line(power, width);
  return `The area is <b>${int(Math.round(l.rate / 100) * 100)} bits a second</b>. The signal is ${int(l.ratio)} times the noise, enough for about ${int(l.levels)} levels.${power > 1 || width > 1 ? " Dashed: the line as it was." : ""}`;
}

export function render(): string {
  const choice = (name: string, legend: string, words: (x: number) => string) =>
    `<fieldset><legend>${legend}</legend>${STEPS.map((x) => `<label><input type="radio" name="lc-${name}" value="${x}"${x === 1 ? " checked" : ""}> ${words(x)}</label>`).join("")}</fieldset>`;
  return `<div class="lc-choices">${choice("power", "Power of the signal", (x) => (x === 1 ? "as it is" : `×${x}`))}${choice("width", "Width of the band", (x) => (x === 1 ? "as it is" : `×${x}`))}</div>
<div class="lc-drawing" data-part="plot">${plotHtml(1, 1)}</div>
<p class="lc-total" data-part="total" role="status">${totalHtml(1, 1)}</p>`;
}
