// Markup of the trace: one line per call, the four elements beside it.
import { KEYS, LONGEST, type Row, run } from "./model.ts";

/** An update of key 1, then of key 2: the pointer to key 1 reads key 2's value. */
export const START = [1, 2];
const SAYS = { right: "key 1’s value", old: "key 1’s old value" };
export const says = (r: Row): string => (r.verdict === "other" ? `key ${r.elements[0].key}’s ${r.elements[0].live ? "" : "old "}value` : SAYS[r.verdict]);

const cell = (r: Row, i: number): string => {
  const e = r.elements[i];
  const written = r.key && e.live && e.value === r.value;
  const cls = [e.live ? "" : "mp-spare", written ? "mp-new" : "", i === 0 ? `mp-p mp-${r.verdict}` : ""].filter(Boolean).join(" ");
  return `<span class="mp-el${cls ? ` ${cls}` : ""}"><b>${e.key ? `key ${e.key}` : "empty"}${e.live ? "" : "<i>spare</i>"}</b>${e.key ? `<span>${e.value}</span>` : ""}</span>`;
};

export const traceHtml = (rows: Row[]): string =>
  rows
    .map((r) => {
      const code = r.key ? `update(${r.key}, ${r.value})` : "p = lookup(1)";
      return `<li class="mp-step"><code>${code}</code><span class="mp-els">${r.elements.map((_, i) => cell(r, i)).join("")}</span><span class="mp-says mp-${r.verdict}"><code>*p</code> reads ${r.reads}:<br> ${says(r)}</span></li>`;
    })
    .join("");

export function render(): string {
  const rows = run(START);
  const buttons = KEYS.map((k) => `<button type="button" class="mp-b" data-key="${k}" disabled>update key ${k}</button>`).join("");
  return (
    `<div class="mp-do">${buttons}<button type="button" class="mp-b" data-part="undo" disabled>undo</button></div>` +
    `<div class="mp-head" aria-hidden="true"><span></span><span class="mp-els"><span class="mp-at">p points here</span><span></span><span></span><span></span></span><span></span></div>` +
    `<ol class="mp-steps" data-part="trace">${traceHtml(rows)}</ol>` +
    `<p class="mp-full" data-part="full" role="status"></p>`
  );
}
export const fullText = (n: number): string => (n >= LONGEST ? "The figure shows at most eight updates." : "");
