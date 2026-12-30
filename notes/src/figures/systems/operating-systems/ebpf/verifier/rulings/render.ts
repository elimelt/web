// Markup for the rulings: one program with the verifier's states beside its
// lines, what the kernels answered, and the table of all of them.

import { esc } from "#lib/format.ts";
import { KERNELS, LIMITS, WIDTHS, indexes, isSafe, key, listing, miss, programs, refusedSafe, type Miss } from "./model.ts";

export const FIRST = "1:mod16";

export function linesHtml(id: string): string {
  return listing(id)
    .map((l) => {
      const notes = l.notes.map((n) => `<span>${esc(n)}</span>`).join("");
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

export function verdictHtml(id: string): string {
  const bad = miss(id);
  const lead = bad ? "Not safe" : "Safe";
  const leaves = /gt15|double/.test(id) ? ", or the program exits before the read" : "";
  const truth = bad ? `${lead}: ${where(id, bad)}` : `${lead}: ${range(id)}${leaves}.`;
  const p = programs[id];
  const no = KERNELS.filter((k) => !p[k].loads);
  const mark = (s: string) => (bad ? s : `<b class="vr-false">${s}</b>`);
  const says = no.length ? ` <q>${esc(p[no[0]].says!)}</q>` : "";
  const kernels = !no.length ? "Both kernels load it." : no.length === 2 ? `${mark("Both kernels reject it.")} 6.18 says:${says}` : `Linux 7.4 loads it. ${mark("Linux 6.18 rejects it:")}${says}`;
  return `<p>${truth}</p><p>${kernels}</p>`;
}

const glyph = (yes: boolean): string => (yes ? "✓" : "✗");

export function cellHtml(id: string, chosen: boolean): string {
  const l = LIMITS.find((x) => id.endsWith(`:${x.id}`))!.label;
  const width = id.startsWith("1") ? "one byte" : "eight bytes";
  const safe = isSafe(id);
  const loads = KERNELS.map((k) => programs[id][k].loads);
  const words = `${safe ? "safe" : "not safe"}, ${KERNELS.map((k, i) => `${k} ${loads[i] ? "loads" : "rejects"} it`).join(", ")}`;
  const inner = `<i>${glyph(safe)}</i>${loads.map((y) => `<i${safe && !y ? ' class="vr-false"' : ""}>${glyph(y)}</i>`).join("")}`;
  return `<button type="button" data-id="${id}" aria-pressed="${chosen}" aria-label="${esc(`${l}, ${width}: ${words}`)}">${inner}</button>`;
}

export function sheetHtml(chosen: string): string {
  const heads = WIDTHS.map(() => `<th scope="col">safe</th>${KERNELS.map((k) => `<th scope="col">${k}</th>`).join("")}`).join("");
  const rows = LIMITS.map((l) => `<tr><th scope="row"><code>${esc(l.label)}</code></th>${WIDTHS.map((w) => `<td colspan="3" data-cell="${key(w, l.id)}">${cellHtml(key(w, l.id), key(w, l.id) === chosen)}</td>`).join("")}</tr>`).join("");
  return `<table><thead><tr><td></td><th colspan="3" scope="colgroup">r1 is one byte</th><th colspan="3" scope="colgroup">eight bytes</th></tr><tr class="vr-sub"><td></td>${heads}</tr></thead><tbody>${rows}</tbody></table>`;
}

export const scoreHtml = (): string =>
  `Safe but rejected: <b class="vr-false">${refusedSafe("6.18")}</b> by 6.18, <b class="vr-false">${refusedSafe("7.4")}</b> by 7.4.`;

export function render(): string {
  return `<div class="vr-program">
<div class="vr-lines" data-part="lines">${linesHtml(FIRST)}</div>
<div class="vr-verdict" data-part="verdict" aria-live="polite">${verdictHtml(FIRST)}</div>
</div>
<div class="vr-sheet"><div data-part="sheet">${sheetHtml(FIRST)}</div>
<p class="vr-score">${scoreHtml()}</p></div>`;
}
