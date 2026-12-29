// The decoder's answers for five words of the program, from the tested model.
import { LINES, type Lines, decode } from "../machine/model.ts";

/** One word of each kind; the two loads and adds of the loop would give the same columns. */
export const COLUMNS: [string, number][] = [["addi", 0x00450513], ["add", 0x00b505b3], ["lw", 0x00052683], ["sw", 0x00a5a823], ["bne", 0xfeb51ae3]];

export function cell(line: keyof Lines, word: number): string {
  const c = decode(word, false, false)!;
  if (line === "PCSel" && (word & 127) === 0x63) return "ALU if ≠";
  return String(c[line]);
}

/** The column the reader fills in: each setting lies under a checkbox, which works without a script. */
const COVERED = "lw";
const covered = (line: string, v: string): string =>
  `<label class="cover"><input type="checkbox" aria-label="Show ${line} for ${COVERED}"><i aria-hidden="true">?</i><span>${v}</span></label>`;

export const render = (): string =>
  `<table><thead><tr><th></th>${COLUMNS.map(([n]) => `<th scope="col"><code>${n}</code></th>`).join("")}</tr></thead><tbody>${LINES.map(
    (l) => `<tr><th scope="row">${l}</th>${COLUMNS.map(([n, w]) => { const v = cell(l, w); return `<td class="${v === "X" ? "open" : ""}">${n === COVERED ? covered(l, v) : v}</td>`; }).join("")}</tr>`,
  ).join("")}</tbody></table>`;
