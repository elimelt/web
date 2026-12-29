// The table's leaves as dots in key order, and what one commit writes.
import { LEAVES, STEPS, cost, touched, type Cost, type Keys } from "./model.ts";

export const COLS = 252;
const ROWS = Math.ceil(LEAVES / COLS);
export const OPENING = { step: STEPS.indexOf(1000), keys: "scattered" as Keys };

/** One path for all the changed leaves; neighbours in a row share a stroke. */
export function dots(pages: number[]): string {
  let d = "";
  for (let i = 0; i < pages.length; ) {
    let j = i + 1;
    while (j < pages.length && pages[j] === pages[j - 1] + 1 && pages[j] % COLS) j++;
    d += `M${pages[i] % COLS} ${Math.floor(pages[i] / COLS)}h${j - i}v1h-${j - i}z`;
    i = j;
  }
  return d;
}

const n = (x: number): string => x.toLocaleString("en-US");
export const bytes = (x: number): string => (x < 1000 ? `${x} bytes` : x < 999_500 ? `${n(+(x / 1000).toPrecision(3))} KB` : `${n(+(x / 1e6).toPrecision(3))} MB`);
export const ratio = (x: number): string => (x < 9.95 ? x.toFixed(1) : String(Math.round(x)));

export function readout(c: Cost): string {
  return `<span><b>${n(c.pages)}</b> ${c.pages === 1 ? "page" : "pages"} changed</span><span><b>${bytes(c.written)}</b> written</span><span><b>${ratio(c.ratio)}</b> bytes per byte changed</span>`;
}

export const asked = (records: number): string => `${n(records)} ${records === 1 ? "record" : "records"} in one commit`;

export function render(): string {
  const records = STEPS[OPENING.step];
  const pages = touched(records, OPENING.keys);
  const radio = (v: Keys, words: string) => `<label><input type="radio" name="pm-keys" value="${v}"${v === OPENING.keys ? " checked" : ""} disabled> ${words}</label>`;
  return `<div class="pm-controls"><label class="pm-slide"><span data-part="asked">${asked(records)}</span><input type="range" name="step" min="0" max="${STEPS.length - 1}" value="${OPENING.step}" aria-valuetext="${asked(records)}" disabled></label>
<span class="pm-keys" role="radiogroup" aria-label="Which records change">${radio("scattered", "scattered keys")}${radio("together", "neighbouring keys")}</span></div>
<svg class="pm-map" viewBox="0 0 ${COLS} ${ROWS}" role="img" aria-label="The ${n(LEAVES)} leaf pages of the table, the changed ones marked"><path class="pm-all" d="M0 0h${COLS}v${ROWS - 1}h${LEAVES % COLS ? (LEAVES % COLS) - COLS : 0}v1h-${LEAVES % COLS || COLS}z"/><path class="pm-hit" data-part="hit" d="${dots(pages)}"/><circle class="pm-find" data-part="find" r="5"${pages.length > 2 ? " hidden" : ""} cx="${(pages[0] % COLS) + 0.5}" cy="${Math.floor(pages[0] / COLS) + 0.5}"/></svg>
<div class="pm-out" data-part="out" aria-live="polite">${readout(cost(records, pages.length))}</div>
<p class="pm-note">Each dot is a page of about 30 records, ${n(LEAVES)} in all, in key order. This commit changes the orange ones.</p>`;
}
