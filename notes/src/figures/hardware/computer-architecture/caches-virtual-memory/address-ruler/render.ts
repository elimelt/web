// Markup for the address ruler: two addresses in binary, and under them the
// slices that the page, the L1 and the L2 read.

import { count } from "#lib/format.ts";
import { BITS, FIRST, L1, L2, OFFSET, bit, compare, hex, type Page } from "./model.ts";

export interface State { second: number; page: Page }

const pct = (bits: number): string => `${((bits / BITS) * 100).toFixed(3)}%`;
/** Where bits from..to stand on the ruler. */
const column = (from: number, to: number): string => `left:${pct(BITS - 1 - to)};width:${pct(to - from + 1)}`;
const bar = (cls: string, from: number, to: number, words: string): string => `<span class="${cls}" style="${column(from, to)}">${words}</span>`;
const row = (cls: string, label: string, cells: string): string => `<div class="ar-row ${cls}"><div class="ar-label">${label}</div><div class="ar-bits">${cells}</div></div>`;
const every = (draw: (i: number) => string): string => Array.from({ length: BITS }, (_, k) => draw(BITS - 1 - k)).join("");

export const pageCells = (page: Page): string => {
  const edge = OFFSET[page];
  return bar("ar-number", edge, BITS - 1, "page number") + bar("ar-offset", 0, edge - 1, page === "4k" ? "place in the page" : "place in the page, left alone by translation");
};

const EDGES = new Set([27, 16, 12, 11, 6, 5, 0]);
const ticks = every((i) => `<span class="ar-tick">${EDGES.has(i) ? i : ""}</span>`);

const firstCells = (second: number): string => every((i) => `<span class="ar-bit${bit(second, i) === bit(FIRST, i) ? "" : " ar-off"}">${bit(FIRST, i)}</span>`);

/** The second address: every bit is a switch. One of them is in the tab order. */
export const secondCells = (second: number, live: boolean, stop = 12): string =>
  every((i) => `<span class="ar-bit ar-flip${bit(second, i) === bit(FIRST, i) ? "" : " ar-off"}" data-bit="${i}"${live ? ` role="button" tabindex="${i === stop ? 0 : -1}" aria-label="Bit ${i} is ${bit(second, i)}, flip it"` : ""}>${bit(second, i)}</span>`);

const versus = ([a, b]: [number, number]): string => `${count(a)} ${a === b ? "=" : "≠"} ${count(b)}`;

const BYTE = bar("ar-byte", 0, L1.from - 1, "which byte");

export function l1Cells({ second }: State): string {
  const v = compare(FIRST, second, "4k");
  const same = v.l1[0] === v.l1[1] && !v.sameBlock;
  const words = v.sameBlock ? "Both are in one block." : same ? `Same set. They compete for ${L1.ways} places.` : "Different sets. Neither can evict the other.";
  return `<p class="ar-says${same ? " ar-same" : ""}">${words}</p>${bar(`ar-set${same ? " ar-same" : ""}`, L1.from, L1.to, versus(v.l1))}${BYTE}`;
}

export function l2Cells({ second, page }: State): string {
  const v = compare(FIRST, second, page);
  const same = v.l2Verdict === "same" && !v.sameBlock;
  const words = v.sameBlock
    ? "Both are in one block."
    : { same: `Same set. They compete for ${L2.ways} places.`, different: "Different sets.", open: "Can't tell: the kernel chose five of the bits." }[v.l2Verdict];
  const cls = `ar-set${same ? " ar-same" : ""}`;
  const bars = v.l2
    ? bar(cls, L2.from, L2.to, versus(v.l2))
    : bar("ar-set ar-hidden", OFFSET[page], L2.to, "?") + bar(cls, L2.from, OFFSET[page] - 1, versus(v.l1));
  return `<p class="ar-says${same ? " ar-same" : ""}">${words}</p>${bars}${BYTE}`;
}

export function distanceWords(second: number): string {
  return second < FIRST ? "bytes before the first" : "bytes after the first";
}

export function render(distance: number): string {
  const s: State = { second: FIRST + distance, page: "4k" };
  // Radio buttons of one name are one group on the whole page, and a page may hold two rulers.
  const pages = (["4k", "2m"] as const).map((p) => `<label><input type="radio" name="page-size-${distance}" value="${p}"${p === s.page ? " checked" : ""} disabled> ${p === "4k" ? "4 KiB" : "2 MiB"}</label>`).join("");
  return [
    `<div class="ar-controls"><label>Second address <input name="distance" inputmode="numeric" value="${count(Math.abs(s.second - FIRST))}" aria-label="Distance between the addresses in bytes" disabled> <span data-part="way">${distanceWords(s.second)}</span></label><span class="ar-pages">Pages of ${pages}</span></div>`,
    row("ar-page", "", `<span data-part="page" class="ar-span">${pageCells(s.page)}</span>`),
    row("ar-ticks", "", ticks),
    row("ar-first", `First <code>${hex(FIRST)}</code>`, `<span data-part="first" class="ar-span">${firstCells(s.second)}</span>`),
    row("ar-second", `Second <code data-part="hex">${hex(s.second)}</code>`, `<span data-part="second" class="ar-span">${secondCells(s.second, false)}</span>`),
    row("ar-l1", "L1 set", `<span data-part="l1" class="ar-span" aria-live="polite">${l1Cells(s)}</span>`),
    row("ar-l2", "L2 set", `<span data-part="l2" class="ar-span" aria-live="polite">${l2Cells(s)}</span>`),
  ].join("\n");
}

export { firstCells };
