// Markup for the line-code figure: one waveform per code over the same data
// bits, with the longest stretch without a transition shaded. The build
// renders it from the default bits; the browser redraws the body with the
// same functions after each edit.

import { esc } from "../../shared/format";
import { CODES, PRESETS, elementsPerBit, encode, fourBFiveBBits, groupBits, longestGap, parseBits, type Signal } from "./model";

/** Up to two decimals, trailing zeros dropped: 8, 0.5, 1.6, 1.25. */
export const fmt = (x: number): string => String(Math.round(x * 100) / 100);

const HIGH = 0.12;
const LOW = 0.88;
const y = (level: number) => (level ? HIGH : LOW);

/** The SVG path of a signal, in data-bit times across and 0..1 down. */
export function wavePath(s: Signal): string {
  const { levels, width } = s;
  let d = `M0 ${y(levels[0])}`;
  levels.forEach((level, i) => {
    d += `H${fmt((i + 1) * width)}`;
    if (i + 1 < levels.length && levels[i + 1] !== level) d += `V${y(levels[i + 1])}`;
  });
  return d;
}

function ticks(labels: (string | number)[], cls: string): string {
  const cells = labels.map((l) => `<span>${l}</span>`).join("");
  return `<div class="lcw-ticks ${cls}" style="--n:${labels.length}" aria-hidden="true">${cells}</div>`;
}

export function body(bits: number[], padded = 0, truncated = false): string {
  const n = bits.length;
  const rows = CODES.map(({ id, name }) => {
    const s = encode(id, bits);
    const [g0, g1] = longestGap(s);
    const grid = Array.from({ length: n - 1 }, (_, i) => `<line x1="${i + 1}" x2="${i + 1}" y1="0" y2="1"/>`).join("");
    const codeBits = id === "4b5b" ? ticks(fourBFiveBBits(bits), "lcw-code") : "";
    const per = elementsPerBit(s);
    return [
      `<div class="lcw-row" data-code="${id}">`,
      `<div class="lcw-head"><span class="lcw-name">${esc(name)}</span>`,
      `<span class="lcw-stat">${fmt(per)} element${per === 1 ? "" : "s"} per bit, <span class="lcw-gaplen">longest gap ${fmt(g1 - g0)} bit time${g1 - g0 === 1 ? "" : "s"}</span></span></div>`,
      codeBits,
      `<svg class="lcw-wave" viewBox="0 0 ${n} 1" preserveAspectRatio="none" role="img" aria-label="${esc(name)} signal; longest stretch without a transition is ${fmt(g1 - g0)} bit times">`,
      `<rect class="lcw-gap" x="${fmt(g0)}" y="0" width="${fmt(g1 - g0)}" height="1"/>`,
      `<g class="lcw-grid">${grid}</g>`,
      `<path class="lcw-line" d="${wavePath(s)}"/>`,
      `</svg></div>`,
    ].join("");
  });
  const note = [
    truncated ? "Showing the first 20 bits." : "",
    padded ? `Padded with ${padded} zero${padded > 1 ? "s" : ""} to whole 4-bit groups.` : "",
  ].join(" ").trim();
  return [ticks(bits, "lcw-data"), ...rows, `<p class="lcw-note" aria-live="polite">${note}</p>`].join("");
}

export interface Props {
  bits?: string;
}

/** The whole figure, rendered at build time. */
export function render(props: Props): string {
  const text = props.bits ?? PRESETS.mixed;
  const parsed = parseBits(text) ?? parseBits(PRESETS.mixed)!;
  const shown = groupBits(parsed.bits);
  const presets = Object.entries({ mixed: "Mixed", zeros: "All 0s", ones: "All 1s" })
    .map(([k, label]) => `<button type="button" name="${k}" aria-pressed="${groupBits(parseBits(PRESETS[k])!.bits) === shown}" disabled>${label}</button>`)
    .join("");
  return [
    `<figure class="lcw">`,
    `<div class="lcw-controls"><label class="lcw-input"><span>Data bits</span><input name="bits" type="text" value="${esc(shown)}" autocomplete="off" spellcheck="false" disabled></label>`,
    `<div class="lcw-presets">${presets}</div></div>`,
    `<div class="lcw-body" data-part="body">${body(parsed.bits, parsed.padded, parsed.truncated)}</div>`,
    `<figcaption>The same data bits under four line codes, on one time axis; dashed lines are data-bit boundaries. The shaded stretch is the longest interval with no transition, during which the receiver's clock runs uncorrected. Manchester follows IEEE 802.3 (a 1 rises at mid-bit, a 0 falls); NRZI starts low. The 4B/5B row shows its code bits above the waveform: five in the time of four data bits. Type up to 20 bits.</figcaption>`,
    `</figure>`,
  ].join("");
}
