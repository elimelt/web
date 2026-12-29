// Markup for the workbench: the slow kernel with its two index lines as
// fields, the sectors one warp touches under each side of the memory line,
// and the bill for the whole matrix.

import { count, esc } from "#lib/format.ts";
import { FEWEST, INSTRUCTIONS, KERNELS, PER_SECTOR, run, type Result, type Source } from "./model.ts";

const CELL = 9;
const TALL = 13;
const GAP = 7;
const ACROSS = 4;
const STRIP = PER_SECTOR * CELL;
const W = ACROSS * STRIP + (ACROSS - 1) * GAP;
const H = 8 * TALL + 7 * GAP;

/** Sectors as strips of eight cells, four to a row, always at the same scale. */
function strips(sectors: boolean[][], side: "read" | "write"): string {
  const used = sectors.reduce((n, s) => n + s.filter(Boolean).length, 0);
  let grey = "";
  let full = "";
  sectors.forEach((cells, i) => {
    const x = (i % ACROSS) * (STRIP + GAP);
    const y = Math.floor(i / ACROSS) * (TALL + GAP);
    grey += `M${x} ${y}h${STRIP}v${TALL}h${-STRIP}z`;
    cells.forEach((on, c) => {
      if (on) full += `M${x + c * CELL + 0.5} ${y}h${CELL - 1}v${TALL}h${1 - CELL}z`;
    });
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${sectors.length} sectors hold ${used} floats that the warp ${side === "read" ? "reads" : "writes"} and ${sectors.length * PER_SECTOR - used} that it doesn’t"><path class="fk-rest" d="${grey}"/><path class="fk-used" d="${full}"/></svg>`;
}

const plural = (n: number, word: string): string => `${count(n)} ${word}${n === 1 ? "" : "s"}`;

export function panelsHtml(r: Result): string {
  const panel = (side: "read" | "write", code: string, s: boolean[][]) =>
    `<div class="fk-panel fk-${side}"><p><code>${code}</code><span>${side === "read" ? "Read" : "Write"}: <b>${plural(s.length, "sector")}</b></span></p>${strips(s, side)}</div>`;
  return panel("read", "input[row * N + col]", r.read) + panel("write", "output[col * N + row]", r.write);
}

/** Read and write sectors of a warp's one load and one store, on a scale that ends at the worst case. */
export function verdictHtml(r: Result): string {
  const worst = 2 * 32;
  const best = 2 * FEWEST;
  const share = (n: number) => `${((100 * n) / worst).toFixed(2)}%`;
  const times = (r.reads + r.writes) / best;
  const ratio = times === 1 ? "exactly as many as the data fills" : `${times.toFixed(times % 1 ? 1 : 0)} times as many as the data would fill`;
  const bar = `<div class="fk-bar" aria-hidden="true"><i class="fk-read" style="width:${share(r.reads)}"></i><i class="fk-write" style="width:${share(r.writes)}"></i><b style="left:${share(best)}"></b></div>`;
  const total = `${r.exact ? `<b>${count(r.total)}</b>` : `About <b>${(r.total / 1e6).toFixed(1)} million</b>`} sectors for the whole matrix, ${ratio}.`;
  const ok = r.fault ? `<b class="fk-bad">No longer a transpose:</b> ${esc(r.fault)}.` : `<b class="fk-good">A correct transpose.</b>`;
  return `${bar}<p>${total}</p><p>${ok}</p>`;
}

export const FEWEST_TOTAL = 2 * FEWEST * INSTRUCTIONS;

export function render(): string {
  const src: Source = KERNELS.slow;
  const r = run(src);
  const field = (name: "row" | "col") =>
    `<label class="fk-line fk-edit"><span><i>int</i> ${name} =</span><textarea name="${name}" rows="1" aria-label="${name}, as a C expression" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" maxlength="90" disabled>${esc(src[name])}</textarea><span>;</span></label>`;
  return `<div class="fk-code"><span class="fk-line fk-note">// transpose&lt;&lt;&lt;N, 1024&gt;&gt;&gt;, N = 8192</span><span class="fk-line"><i>for</i> (<i>int</i> j = 0; j &lt; N / blockDim.x; ++j) {</span>${field("row")}${field("col")}<span class="fk-line fk-in">output[col * N + row] = input[row * N + col];</span><span class="fk-line">}</span></div>
<p class="fk-names">Both lines can be edited, with <code>threadIdx.x</code>, <code>blockIdx.x</code>, <code>blockDim.x</code>, <code>N</code>, <code>j</code>, numbers and <code>+ - * / % ( )</code>. <button type="button" data-part="again" hidden>Back to the slow kernel</button></p>
<div class="fk-panels" data-part="panels">${panelsHtml(r)}</div>
<p class="fk-legend">One warp’s 32 threads, in one step of the loop. A strip is a 32-byte sector. Colour marks the floats they asked for, grey the rest of it. The line across the bar marks the sectors that the data alone would fill.</p>
<div class="fk-verdict" data-part="verdict" aria-live="polite">${verdictHtml(r)}</div>`;
}
