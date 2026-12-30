// Markup for the rulings: one program with the kernels' notes beside its
// lines, the question about it, and the sheet of all of them.

import { esc } from "#lib/format.ts";
import { KERNELS, LIMITS, WIDTHS, indexes, isSafe, key, keys, listing, miss, programs, tally, type Miss } from "./model.ts";

/** What the reader said about a program ("safe" is true), or null where the answer was only shown. */
export type Guesses = Map<string, boolean | null>;
export const FIRST = "1:mod16";
/** The opening of the page has already answered these two. */
export const OPENING: Guesses = new Map([[FIRST, null], ["1:and15", null]]);

export function linesHtml(id: string, open: boolean): string {
  let hidden = false;
  return listing(id)
    .map((l) => {
      if (l.slot === "limit") hidden = !open;
      const notes = hidden ? "" : l.notes.map((n) => `<span>${esc(n)}</span>`).join("");
      return `<div class="vr-line${l.slot ? " vr-slot" : ""}${l.dim ? " vr-dim" : ""}"><code>${esc(l.code)}</code><span class="vr-note">${notes}</span></div>`;
    })
    .join("");
}

const value = (v: bigint): string => (v === (1n << 64n) - 1n ? "-1" : v === 1n << 63n ? "2<sup>63</sup>" : String(v));

function where(id: string, m: Miss): string {
  if (id === "8:test_double") return `r1 = ${value(m.value)} passes the test, because doubling it overflows to 0.`;
  if (m.index < 0n) return `r1 = ${value(m.value)} ${id === "8:sgt15" ? "passes the test and " : ""}reads the byte before the table.`;
  return `r1 = ${value(m.value)} reads index ${m.index}, and the last byte is 15.`;
}

function range(id: string): string {
  const [lo, hi] = indexes(id);
  return lo === hi ? `the index is always ${lo}` : `the index is always from ${lo} to ${hi}`;
}

export function verdictHtml(id: string, said: boolean | null): string {
  const bad = miss(id);
  const can = bad ? "it can" : "it can’t";
  const lead = said === null ? (bad ? "It can read outside the table" : "It never reads outside the table") : said === !bad ? `Right, ${can}` : `No, ${can}`;
  const leaves = /gt15|double/.test(id) ? ", or the program has left" : "";
  const truth = bad ? `${lead}: ${where(id, bad)}` : `${lead}: ${range(id)}${leaves}.`;
  const p = programs[id];
  const no = KERNELS.filter((k) => !p[k].loads);
  const mark = (s: string) => (bad ? s : `<b class="vr-false">${s}</b>`);
  const says = no.length ? ` <q>${esc(p[no[0]].says!)}</q>` : "";
  const kernels = !no.length ? "Both kernels load it." : no.length === 2 ? `${mark("Both kernels refuse it.")} 6.18 says:${says}` : `Linux 7.4 loads it. ${mark("Linux 6.18 refuses it:")}${says}`;
  return `<p>${truth}</p><p>${kernels}</p>`;
}

const glyph = (yes: boolean): string => (yes ? "✓" : "✗");

export function cellHtml(id: string, open: boolean, chosen: boolean): string {
  const l = LIMITS.find((x) => id.endsWith(`:${x.id}`))!.label;
  const width = id.startsWith("1") ? "one byte" : "eight bytes";
  const safe = isSafe(id);
  const loads = KERNELS.map((k) => programs[id][k].loads);
  const words = open ? `${safe ? "safe" : "not safe"}, ${KERNELS.map((k, i) => `${k} ${loads[i] ? "loads" : "refuses"} it`).join(", ")}` : "not ruled on yet";
  const inner = open ? `<i>${glyph(safe)}</i>${loads.map((y) => `<i${safe && !y ? ' class="vr-false"' : ""}>${glyph(y)}</i>`).join("")}` : "<i></i><i>?</i><i></i>";
  return `<button type="button" data-id="${id}" aria-pressed="${chosen}" aria-label="${esc(`${l}, ${width}: ${words}`)}">${inner}</button>`;
}

export function sheetHtml(guesses: Guesses, chosen: string): string {
  const heads = WIDTHS.map(() => `<th scope="col">safe</th>${KERNELS.map((k) => `<th scope="col">${k}</th>`).join("")}`).join("");
  const rows = LIMITS.map((l) => `<tr><th scope="row"><code>${esc(l.label)}</code></th>${WIDTHS.map((w) => `<td colspan="3" data-cell="${key(w, l.id)}">${cellHtml(key(w, l.id), guesses.has(key(w, l.id)), key(w, l.id) === chosen)}</td>`).join("")}</tr>`).join("");
  return `<table><thead><tr><td></td><th colspan="3" scope="colgroup">r1 is one byte</th><th colspan="3" scope="colgroup">eight bytes</th></tr><tr class="vr-sub"><td></td>${heads}</tr></thead><tbody>${rows}</tbody></table>`;
}

export function scoreHtml(guesses: Guesses): string {
  const t = tally(guesses);
  const mine = t.ruled ? `You were right on ${t.right} of ${t.ruled}. ` : "";
  return `${mine}Safe but refused: <b class="vr-false">${t.refusedSafe["6.18"]}</b> by 6.18, <b class="vr-false">${t.refusedSafe["7.4"]}</b> by 7.4.`;
}

export function render(): string {
  const all: Guesses = new Map(keys.map((id) => [id, null]));
  return `<div class="vr-program">
<div class="vr-lines" data-part="lines">${linesHtml(FIRST, true)}</div>
<div class="vr-ask" data-part="ask" hidden><span>Can it ever read outside the table?</span> <button type="button" name="can" disabled>It can</button> <button type="button" name="cannot" disabled>It can’t</button></div>
<div class="vr-verdict" data-part="verdict" aria-live="polite">${verdictHtml(FIRST, null)}</div>
<button type="button" class="vr-next" name="next" hidden disabled>Next program</button>
</div>
<div class="vr-sheet"><div data-part="sheet">${sheetHtml(all, FIRST)}</div>
<p class="vr-score"><span data-part="score" aria-live="polite">${scoreHtml(all)}</span> <button type="button" name="all" hidden disabled>Show every answer</button></p></div>`;
}
