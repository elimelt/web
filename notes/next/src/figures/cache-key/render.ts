// Markup for the cache key figure: one editable line of Python, a few keys to
// start from, and the prompts served with it. The opening state is recorded
// from the model (opening.json, checked by the test).

import { esc } from "../../lib/format.ts";
import { PRESETS, TRIED, type Result, type Row } from "./model.ts";
import opening from "./opening.json" with { type: "json" };

/** Blocks the right key reuses on the four prompts, to compare a correct but wasteful key with. */
export const BEST = 4;

const list = (names: string[]): string => (names.length ? `after ${names.map((s) => `“${esc(s)}”`).join(" ")}` : "at the start");

function rowHtml(r: Row, i: number, added: boolean): string {
  const blocks = r.blocks
    .map((b) => {
      const title = b.state === "computed" ? "computed" : `reused from prompt ${b.from! + 1}${b.state === "wrong" ? ", with different K,V" : ""}`;
      return `<span class="ck-block ck-${b.state}" title="${title}">${esc(b.text)}</span>`;
    })
    .join(" ");
  const ok = r.got === r.want;
  const answer = ok ? `<strong>${esc(r.got)}</strong>` : `<strong class="ck-bad">${esc(r.got)}</strong> <span class="ck-want">should be <b>${esc(r.want)}</b></span>`;
  return `<li${added ? ' class="ck-added"' : ""}><span class="ck-user">${i + 1}&ensp;${esc(r.user)}</span><span class="ck-prompt">${blocks} <span class="ck-answer">${answer}</span></span></li>`;
}

export function rowsHtml(r: Result): string {
  return r.rows.map((row, i) => rowHtml(row, i, r.added >= 0 && i >= r.added)).join("");
}

export function verdictHtml(r: Result): string {
  if (r.clash) {
    const { block, row, from, here, there } = r.clash;
    const lead = r.added >= 0 ? "Wrong, though the first four prompts don’t show it. The page added some that do." : "Wrong.";
    const same = here.join() === there.join();
    const why = same
      ? `Prompt ${row + 1} was given K,V computed for a different block of prompt ${from + 1}.`
      : `“${esc(block)}” ${list(there)} and ${list(here)} have different K,V but the same key.`;
    const answers = r.rows.some((x) => x.got !== x.want) ? "" : " The next words happen to come out right; the numbers behind them are not.";
    return `<b class="ck-bad">${lead}</b> ${why}${answers}`;
  }
  const blocks = `${r.reused} of ${r.total} blocks reused.`;
  if (r.reused < BEST) return `<b>Never wrong, but it misses.</b> ${blocks} The K,V don’t depend on something this key names.`;
  return `<b class="ck-good">Nothing breaks it.</b> ${blocks} The page tried ${TRIED} short prompts and no two blocks with different K,V share a key.`;
}

export function render(): string {
  const r = opening as Result;
  const presets = PRESETS.map((p, i) => `<button type="button" name="preset" value="${esc(p)}" aria-pressed="${i === 0}" disabled>${esc(p)}</button>`).join("");
  return `<div class="ck-code"><span class="ck-line"><i>def</i> key(before, block, user):</span><span class="ck-note"># before: the list of blocks to the left</span><label class="ck-line ck-edit"><i>return</i><input type="text" name="key" value="${esc(PRESETS[0])}" aria-label="The key, as a Python expression" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" maxlength="80" disabled></label></div>
<div class="ck-presets" role="group" aria-label="Keys to try">${presets}</div>
<ol class="ck-rows" data-part="rows">${rowsHtml(r)}</ol>
<p class="ck-key"><i class="ck-computed"></i> computed, as the last block always is <i class="ck-reused"></i> reused <i class="ck-wrong"></i> reused, but wrong for this prompt</p>
<p class="ck-verdict" data-part="verdict" aria-live="polite">${verdictHtml(r)}</p>`;
}
