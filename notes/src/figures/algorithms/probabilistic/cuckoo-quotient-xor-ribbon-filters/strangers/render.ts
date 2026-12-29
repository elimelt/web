import { LETTERS } from "../letters/model.ts";
import { sieve } from "./model.ts";

const NAMES = ["8 cells", "16 cells", "24 cells", "32 cells"];

export function rowsHtml(first: string): string {
  return sieve(first)
    .map(
      ({ at, asked, passed }, i) =>
        `<div class="fs-row"><div class="fs-cells"><span aria-hidden="true">${LETTERS.map((c) => `<i class="${at[c] ? "fs-one" : ""}">${c}</i>`).join("")}</span><small>${NAMES[i]}</small></div><p>${asked
          .map((w) => (passed.includes(w) ? `<b>${w}</b>` : `<s>${w}</s>`))
          .join(" ")}</p><strong>${passed.length}<small> pass</small></strong></div>`,
    )
    .join("");
}
export const render = (first: string): string => rowsHtml(first);
