// The 16 bits of a lookup table as a memory: four inputs pick the row that is read.

import { address, bitOf, hex, output, START, TABLES, used, type Table } from "../model.ts";

export const PRESETS: [string, string][] = [
  ["sum", "sum bit"],
  ["carry", "carry"],
  ["parity", "XOR of four"],
  ["and", "AND of four"],
];
const INPUTS = [3, 2, 1, 0];

export const inputText = (t: Table, i: number): string => `i${i} = ${bitOf(t.at, i)}`;
export const digitOf = (t: Table, four: number): string => hex(t.init)[3 - four];
export const readsHtml = (t: Table): string => `reads row <b>${address(t.at)}</b>, so the output is <b>${output(t)}</b>`;
export function usedText(t: Table): string {
  const names = used(t.init).sort((a, b) => b - a).map((i) => `i${i}`);
  return names.length === 0 ? "No input changes the output." : names.length === 4 ? "Each of the four inputs can change the output." : `Only ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`} can change the output.`;
}
export const initHtml = (t: Table): string => [3, 2, 1, 0].map((f) => `<span${f === t.at >> 2 ? ' class="on"' : ""}>${digitOf(t, f)}</span>`).join("");

const row = (t: Table, n: number): string =>
  `<button type="button" data-bit="${n}" aria-label="Row ${address(n)} holds ${bitOf(t.init, n)}"${n === t.at ? ' class="on"' : ""} disabled><span>${address(n)}</span><b>${bitOf(t.init, n)}</b></button>`;
const four = (t: Table, f: number): string =>
  `<div class="lu-four"><div>${[0, 1, 2, 3].map((k) => row(t, f * 4 + k)).join("")}</div><span class="lu-digit" data-digit="${f}" aria-hidden="true">${digitOf(t, f)}</span></div>`;

export const render = (t: Table = START): string => `<div class="lu-in" role="group" aria-label="Inputs of the table">${INPUTS.map((i) => `<button type="button" data-input="${i}" aria-pressed="${bitOf(t.at, i) === 1}" disabled>${inputText(t, i)}</button>`).join("")}</div>
<p class="lu-reads" data-part="reads" aria-live="polite">${readsHtml(t)}</p>
<div class="lu-memory" role="group" aria-label="The 16 stored bits">${[0, 2].map((c) => `<div>${four(t, c)}${four(t, c + 1)}</div>`).join("")}</div>
<p class="lu-init">INIT = <code data-part="init">${initHtml(t)}</code> <span data-part="used">${usedText(t)}</span></p>
<div class="lu-presets" role="group" aria-label="Contents to load">${PRESETS.map(([k, name]) => `<button type="button" data-preset="${k}" aria-pressed="${t.init === TABLES[k]}" disabled>${name}</button>`).join("")}</div>`;
