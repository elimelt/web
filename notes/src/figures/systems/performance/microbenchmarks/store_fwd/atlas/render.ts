// Markup of the atlas. Shared by the build and the browser.

import { CLAUSES, COLUMNS, ROWS, SIZE, blamed, find, parse, score, type Cell, type Guess, type Kind, type Row } from "./model.ts";

/** Height of a row's drawing, in the units of its viewBox: 21 cycles fill 20 of them. */
const TALL = 25;
const height = (cycles: number) => Math.max(1.6, (cycles / 21) * 20);

export interface State { at: Cell; on: Map<string, number> }
export const start = (): State => ({ at: find(16, 4, 6)!, on: parse("cross 8 start size end 32") });

const bar = (c: Cell) => {
  const h = height(c.median);
  return `M${c.d + 0.1} ${TALL}h.8v${-h.toFixed(2)}h-.8z`;
};
const path = (name: string, cells: Cell[], shape: (c: Cell) => string) => (cells.length ? `<path class="${name}" d="${cells.map(shape).join("")}"/>` : "");

export function bars(row: Row, on: Guess): string {
  const of = (kind: Kind) => row.cells.filter((c) => c.kind === kind);
  const stalled = of("stalled");
  const free = of("free");
  let lines = "";
  for (let x = 8; x < row.s; x += 8) lines += `M${x - 0.06} 0h.12v${TALL}h-.12z`;
  return `<rect class="fa-store" width="${row.s}" height="${TALL}"/><path class="fa-eights" d="${lines}"/>`
    + path("fa-hollow", free, (c) => `M${c.d} 0h1v${TALL}h-1z`)
    + path("fa-free", free, bar)
    + path("fa-forwarded", of("forwarded"), bar)
    + path("fa-unmatched", stalled.filter((c) => !blamed(c, on)), bar)
    + path("fa-stalled", stalled.filter((c) => blamed(c, on)), bar)
    + path("fa-wrong", row.cells.filter((c) => c.kind !== "stalled" && blamed(c, on)), (c) => `M${c.d + 0.1} 0h.8v14h-.8z`);
}

const SAYS: Record<Kind, string> = { free: "no wait", forwarded: "forwarded", stalled: "stalled" };
const bytes = (n: number) => `${n} byte${n === 1 ? "" : "s"}`;

export function readout({ at: c }: State): string {
  return `<p>Store ${bytes(c.s)}, load ${c.l} from byte ${c.d}</p>
<p class="fa-big fa-is-${c.kind}"><b>${c.median}</b> cycles, ${SAYS[c.kind]}</p>
<p class="fa-small">middle half of 21 runs: ${c.q1 === c.q3 ? c.q1 : `${c.q1} to ${c.q3}`}</p>`;
}

export function verdict({ on }: State): string {
  const { left, wrong } = score(on);
  const matched = left ? `<b>${293 - left}</b> of 293 stalls match.` : "<b>All 293 stalls match.</b>";
  return `${matched}${wrong.length ? ` <span class="fa-oops">${wrong.length} loads match without stalling.</span>` : ""}`;
}

/** The outline of the chosen load, over the bytes it reads. */
export const span = (c: Cell): string => `left:${(c.d / COLUMNS) * 100}%;width:${(c.l / COLUMNS) * 100}%`;

const swatch = (name: string, cycles: number, words: string, range: string) =>
  `<li><svg viewBox="0 0 3 ${TALL}" preserveAspectRatio="none" aria-hidden="true"><rect class="fa-store" width="3" height="${TALL}"/>${name === "free" ? `<path class="fa-hollow" d="M0 0h3v${TALL}h-3z"/>` : ""}<path class="fa-${name}" d="M.3 ${TALL}h2.4v${-height(cycles)}h-2.4z"/></svg><span>${words}<small>${range}</small></span></li>`;

export function render(): string {
  const state = start();
  const ticks = Array.from({ length: 9 }, (_, i) => `<span style="left:${i * 12.5}%"${i % 2 ? ' class="fa-odd"' : ""}>${i * 8}</span>`).join("");
  const rows = ROWS.map((r, i) => {
    const first = r.l === 1;
    const chosen = r.s === state.at.s && r.l === state.at.l;
    return `<div class="fa-row${first ? " fa-first" : ""}" data-row="${i}"><b>${first ? r.s : ""}</b><i>${r.l}</i><div class="fa-plot"><svg viewBox="0 0 ${COLUMNS} ${TALL}" preserveAspectRatio="none" aria-hidden="true">${bars(r, state.on)}</svg>${chosen ? `<span class="fa-pick" data-part="pick" style="${span(state.at)}"></span>` : ""}</div></div>`;
  }).join("");
  return `<div class="fa-field" data-part="field" tabindex="0" role="group" aria-label="Every load that fits inside a store, by first byte. Arrow keys move the chosen load.">
<div class="fa-head"><b>store</b><i>load</i><div>first byte the load reads</div></div>
<div class="fa-axis"><div>${ticks}</div></div>
${rows}
<div class="fa-corner"><ul>${swatch("free", 0.5, "no wait", "0.5 cycles")}${swatch("forwarded", 6, "forwarded", "5 to 8")}${swatch("stalled", 20, "stalled", "about 20")}</ul>
<div class="fa-readout" data-part="readout" aria-live="polite">${readout(state)}</div></div>
</div>
<div class="fa-rule"><p class="fa-ask">After a store of 16 bytes or more, a load stalls if it is</p>
<div class="fa-clauses">${CLAUSES.map((k) => `<div class="fa-clause" role="group" aria-label="${k.who} ${k.what}"><p><b>${k.who}</b> ${k.what}</p>${k.choices.map((n) => `<button type="button" name="${k.name}" value="${n}" aria-pressed="${state.on.get(k.name) === n}" disabled>${n === SIZE ? "its size" : n}</button>`).join("")}</div>`).join("")}</div>
<p class="fa-verdict" data-part="verdict" aria-live="polite">${verdict(state)}</p></div>`;
}
