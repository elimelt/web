// Markup of the batches: one lane a clip, to the scale of the window.

import { count } from "#lib/format.ts";
import { CLIPS, WINDOW, arrival, computed, kept, longest, sorted, sound } from "./model.ts";

const pct = (n: number): string => `${((100 * n) / WINDOW).toFixed(2)}%`;
const say = (s: number): string => `${s.toFixed(1)} s`;

function lane(clip: number, length: number, held: number | null): string {
  const s = CLIPS[clip];
  const n = sound(s);
  const k = kept(s);
  const refill = length > k ? `<i class="pb-refill" style="left:${pct(k)};width:${pct(length - k)}"></i>` : "";
  const label = `${say(s)} recording, ${k === WINDOW ? "too long to cut" : `cut to ${k} positions`}${length > k ? `, with more padding kept, up to ${length}` : ""}`;
  return `<button type="button" class="pb-clip" data-clip="${clip}" aria-pressed="${clip === held}" aria-label="${label}" disabled><b>${say(s)}</b><span class="pb-lane"><i class="pb-sound" style="width:${pct(n)}"></i><i class="pb-margin" style="left:${pct(n)};width:${pct(k - n)}"></i>${refill}</span></button>`;
}

export function batchesHtml(batches: number[][], held: number | null = null): string {
  return batches
    .map((b, i) => {
      const length = longest(b);
      return `<div class="pb-batch"><p><span>Batch ${i + 1}</span><span>4 × ${count(length)} = ${count(4 * length)}</span></p>${b.map((c) => lane(c, length, held)).join("")}</div>`;
    })
    .join("");
}

export function scoreHtml(batches: number[][]): string {
  const n = computed(batches);
  const best = n === computed(sorted()) ? ` <span class="pb-best">No other batches of four need fewer.</span>` : "";
  return `<b>${count(n)}</b> positions computed. Uncut, the twelve windows are ${count(CLIPS.length * WINDOW)}.${best}`;
}

export const render = (): string => `<p class="pb-key"><span><i class="pb-sound"></i>sound</span><span><i class="pb-margin"></i>padding the rule keeps</span><span><i class="pb-refill"></i>more padding, to match the longest</span></p>
<div class="pb-batches" data-part="batches">${batchesHtml(arrival())}</div>
<p class="pb-score" data-part="score" aria-live="polite">${scoreHtml(arrival())}</p>`;
