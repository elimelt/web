// Markup of the split: the launch as a line of code whose arguments can be
// changed, one thread's share in words, and the block as rows of 128 elements.

import { count } from "#lib/format.ts";
import { LANES, N, SIZES, WARPS, loads, runs, type Launch } from "./model.ts";

export const DEFAULT: Launch = { size: 1024, warps: 4, even: true };
export const THREAD = 5;
const ROW = 128;

const span = ([a, b]: [number, number]): string => (a === b ? `${a}` : `<span class="tb-run">${a}–${b}</span>`);

/** "20–23, 148–151, 276–279 and so on to 916–919" */
function list(all: [number, number][]): string {
  if (all.length === 1) return span(all[0]);
  if (all.length <= 4) return `${all.slice(0, -1).map(span).join(", ")} and ${span(all.at(-1)!)}`;
  return `${all.slice(0, 3).map(span).join(", ")} and so on to ${span(all.at(-1)!)}`;
}

export function say(l: Launch, thread: number): string {
  const mine = runs(l, thread);
  const each = mine[0][1] - mine[0][0] + 1;
  const total = mine.length * each;
  return `adds ${total === 1 ? "element" : "elements"} <b>${list(mine)}</b>.`;
}

export function loadsHtml(l: Launch, thread: number): string {
  const one = loads(l, thread);
  const shown = one.length > 10 ? one.slice(0, 8) : one;
  const chips = shown.map((r) => `<li>a[${span(r)}]</li>`).join("") + (shown.length < one.length ? `<li class="tb-more">and ${one.length - shown.length} more</li>` : "");
  const bytes = 4 * (one[0][1] - one[0][0] + 1);
  return `<p>It loads <code>a</code> with <b>${one.length} ${one.length === 1 ? "instruction" : "instructions"}</b> of ${bytes} bytes, and <code>b</code> likewise:</p><ul class="tb-loads">${chips}</ul>`;
}

/** The block, each row 128 elements wide: the thread's loads on its warp's share. */
export function blockHtml(l: Launch, thread: number): string {
  const warp = Math.floor(thread / LANES);
  const rows = Array.from({ length: l.size / ROW }, () => "");
  const add = (a: number, b: number, cls: string) => {
    for (let e = a; e <= b; ) {
      const row = Math.floor(e / ROW);
      const end = Math.min(b, (row + 1) * ROW - 1);
      rows[row] += `<i class="${cls}" style="left:${((e % ROW) / ROW) * 100}%;width:${((end - e + 1) / ROW) * 100}%"></i>`;
      e = end + 1;
    }
  };
  // A warp's 32 threads take neighbouring runs, so its share is runs too.
  const last = runs(l, warp * LANES + LANES - 1);
  runs(l, warp * LANES).forEach((r, i) => add(r[0], last[i][1], "tb-warp"));
  for (const r of loads(l, thread)) add(r[0], r[1], "tb-mine");
  return rows.map((r) => `<div class="tb-row">${r}</div>`).join("");
}

export function rowsHtml(l: Launch): string {
  // Every other row is named once there are many.
  const step = l.size > 1024 ? 4 : 1;
  return Array.from({ length: l.size / ROW }, (_, r) => `<span>${r % step ? "" : count(r * ROW)}</span>`).join("");
}

export function keyHtml(l: Launch, thread: number): string {
  const warp = Math.floor(thread / LANES);
  const rest = l.warps === 1 ? "" : `<span class="tb-k tb-k-all">other warps</span>`;
  return `<span class="tb-k tb-k-mine">thread ${thread}</span><span class="tb-k tb-k-warp">the rest of its warp, threads ${warp * LANES} to ${warp * LANES + LANES - 1}</span>${rest}`;
}

const options = (all: number[], chosen: number, name: (n: number) => string = String): string => all.map((n) => `<option value="${n}"${n === chosen ? " selected" : ""}>${name(n)}</option>`).join("");
const underscored = (n: number): string => count(n).replace(/,/g, "_");

export function render(): string {
  const l = DEFAULT;
  return `<div class="tb-call"><span>add_kernel[grid](a, b, c,</span><label>n=<select name="n" disabled>${options([N.even, N.odd], N.even, underscored)}</select>,</label> <label>BLOCK_SIZE=<select name="size" disabled>${options(SIZES, l.size)}</select>,</label> <label>num_warps=<select name="warps" disabled>${options(WARPS, l.warps)}</select>)</label></div>
<div class="tb-shown"><div class="tb-say" aria-live="polite"><p><label>Thread <input name="thread" type="number" min="0" max="${LANES * l.warps - 1}" value="${THREAD}" inputmode="numeric" disabled></label> <span data-part="say">${say(l, THREAD)}</span></p><div data-part="loads">${loadsHtml(l, THREAD)}</div></div>
<div class="tb-key" data-part="key">${keyHtml(l, THREAD)}</div>
<div class="tb-block"><div class="tb-rows" data-part="rows" aria-hidden="true">${rowsHtml(l)}</div><div class="tb-strip" data-part="strip" aria-hidden="true">${blockHtml(l, THREAD)}</div></div>
<p class="tb-cap">The first block, 128 elements to a row. One solid mark is one load. Press an element to select its thread.</p></div>`;
}
