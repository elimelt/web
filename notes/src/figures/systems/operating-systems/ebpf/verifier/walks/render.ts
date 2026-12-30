// Markup for the walks: the same program twice, differing in its last use of
// r5. One dot is one instruction processed; each row is one walk.

import { LENGTH, SIZES, bytePlace, processed, walks, type Last } from "./model.ts";

const STEP = 12;
const ROW = 14;
const TOP = 34;
const LEFT = 8;
/** One scale for every number of bytes, so more work is drawn as more. */
const WIDTH = LEFT * 2 + STEP * (LENGTH(SIZES.at(-1)!) - 1) + 52;
export const START = 3;
/** The branch taken when the packet has fewer bytes than the program tests. */
const TOO_SHORT = 5;

const CODE: Record<Last, string> = { store: "map[0] = r5", index: "r0 = map[r5]" };
const x = (place: number): number => LEFT + place * STEP;
const y = (row: number): number => TOP + row * ROW;

export function drawing(k: number, last: Last): string {
  const all = walks(k, last);
  const height = y(all.length - 1) + 12;
  const end = bytePlace(k);
  const labels =
    Array.from({ length: k }, (_, b) => `<text class="vw-lab" font-size="11" x="${x(bytePlace(b) + 1)}" y="12" text-anchor="middle">[${b}]</text><line class="vw-tick" stroke="currentColor" stroke-width="2" x1="${x(bytePlace(b)) - 4}" x2="${x(bytePlace(b) + 2) + 4}" y1="19" y2="19"/>`).join("") +
    `<text class="vw-lab" font-size="11" x="${x(end + 1) + 6}" y="12" text-anchor="middle">${last === "store" ? "store r5" : "use r5"}</text><line class="vw-tick" stroke="currentColor" stroke-width="2" x1="${x(end) - 4}" x2="${x(end + 3) + 4}" y1="19" y2="19"/>`;
  const lines = all
    .map((w) => {
      const from = w.dots[0] ?? w.ring!;
      const to = w.ring ?? w.dots.at(-1)!;
      const run = to > from ? `<line x1="${x(from)}" x2="${x(to)}" y1="${y(w.row)}" y2="${y(w.row)}"/>` : "";
      if (w.parent < 0) return run;
      const fork = x(w.from!);
      return `<path d="M${fork} ${y(w.parent)}V${y(w.row) - 5}q0 5 5 5H${x(from)}"/>${run}`;
    })
    .join("");
  const dots = all.map((w) => w.dots.map((d) => `<circle cx="${x(d)}" cy="${y(w.row)}" r="2.7"/>`).join("") + (w.ring === null ? "" : `<circle class="vw-ring" fill="none" stroke="currentColor" stroke-width="2" cx="${x(w.ring)}" cy="${y(w.row)}" r="3.6"/>`)).join("");
  const ends = all.map((w) => (w.r5 === null && w.from !== TOO_SHORT ? "" : `<text class="vw-r5" font-size="11" x="${x(w.ring ?? w.dots.at(-1)!) + 9}" y="${y(w.row) + 4}">${w.r5 === null ? "too short" : `r5 = ${w.r5}`}</text>`)).join("");
  const words = `${all.length} walks, ${processed(k, last)} instructions processed`;
  return `<svg viewBox="0 0 ${WIDTH} ${height}" role="img" aria-label="${CODE[last]} with ${k} byte${k > 1 ? "s" : ""}: ${words}">${labels}<g class="vw-lines" fill="none" stroke="currentColor">${lines}</g>${dots}${ends}</svg>`;
}

const panel = (k: number, last: Last): string => `<div class="vw-panel"><p class="vw-code"><code>${CODE[last]}</code> <b data-part="${last}-n">${processed(k, last)}</b> instructions</p><div data-part="${last}">${drawing(k, last)}</div></div>`;

export const sizeWords = (k: number): string => `${k} byte${k > 1 ? "s" : ""}`;

export function render(): string {
  return `<div class="vw-pair">${panel(START, "store")}${panel(START, "index")}</div>
<div class="vw-foot"><label class="vw-size">Bytes tested <input type="range" name="k" min="1" max="${SIZES.at(-1)}" value="${START}" disabled> <output data-part="size">${sizeWords(START)}</output></label>
<span class="vw-key"><svg width="26" height="10" aria-hidden="true"><circle cx="5" cy="5" r="2.7"/></svg>an instruction processed</span><span class="vw-key"><svg width="26" height="10" aria-hidden="true"><circle class="vw-ring" fill="none" stroke="currentColor" stroke-width="2" cx="5" cy="5" r="3.6"/></svg>stopped: an earlier walk covers this</span></div>`;
}
