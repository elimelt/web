// Markup for the padding-packing figure. The build renders the simulated
// queue packed in arrival order; the client swaps clips between batches and
// redraws every row and the totals from these functions.

import { esc } from "../../shared/format";
import {
  BATCH,
  batchCost,
  contentTokens,
  encoderMs,
  FIRST_SEED,
  keptTokens,
  MARGIN,
  N_CTX,
  packingMs,
  queue,
  sortedPacking,
  unprunedMs,
} from "./model";

export interface State {
  seed: number;
  durations: number[];
  /** batches[b] lists clip indices. */
  batches: number[][];
  selected: number | null;
}

export const arrival = (n: number): number[][] => {
  const out: number[][] = [];
  for (let i = 0; i < n; i += BATCH) out.push(Array.from({ length: Math.min(BATCH, n - i) }, (_, j) => i + j));
  return out;
};

export function initialState(seed = FIRST_SEED): State {
  const durations = queue(seed);
  return { seed, durations, batches: arrival(durations.length), selected: null };
}

const pct = (positions: number): string => `${((100 * positions) / N_CTX).toFixed(3)}%`;
const sec = (ms: number): string => `${(ms / 1000).toFixed(2)} s`;

function lane(s: State, clip: number, length: number): string {
  const d = s.durations[clip];
  const c = contentTokens(d);
  const kept = keptTokens(d);
  const sel = s.selected === clip;
  const pruned = kept < N_CTX;
  const segs = [
    `<span class="pad-packing-content" style="width:${pct(c)}"></span>`,
    `<span class="pad-packing-margin" style="left:${pct(c)};width:${pct(kept - c)}"></span>`,
    length > kept ? `<span class="pad-packing-batchpad" style="left:${pct(kept)};width:${pct(length - kept)}"></span>` : "",
  ].join("");
  const label = `Clip of ${d.toFixed(1)} seconds, ${c} positions${pruned ? `, ${kept} kept after pruning` : ", too long to prune"}, padded to ${length} in its batch${length > kept ? ` (${length - kept} positions of batch padding)` : ""}.${sel ? " Selected; pick another clip to swap." : ""}`;
  return `<button type="button" class="pad-packing-lane${sel ? " pad-packing-sel" : ""}" data-clip="${clip}" aria-pressed="${sel}" aria-label="${esc(label)}" disabled>${segs}<span class="pad-packing-name">${d.toFixed(1)} s</span></button>`;
}

export function rows(s: State): string {
  return s.batches
    .map((b, r) => {
      const cost = batchCost(b.map((i) => s.durations[i]));
      const head = `<div class="pad-packing-head"><span>Batch ${r + 1}</span><span>${b.length} × ${cost.length} positions = ${sec(cost.ms)}</span></div>`;
      const lanes = b.map((i) => lane(s, i, cost.length)).join("");
      return `<div class="pad-packing-row" data-row="${r}">${head}<div class="pad-packing-lanes">${lanes}<span class="pad-packing-edge" style="left:${pct(cost.length)}" aria-hidden="true"></span></div></div>`;
    })
    .join("");
}

export function totals(s: State): string {
  const mine = packingMs(s.durations, s.batches);
  const sorted = packingMs(s.durations, sortedPacking(s.durations));
  const full = unprunedMs(s.durations);
  const kept = s.durations.reduce((a, d) => a + keptTokens(d), 0);
  const ideal = s.durations.reduce((a, d) => a + encoderMs(keptTokens(d)), 0);
  const row = (name: string, ms: number, cls: string) =>
    `<div class="pad-packing-bar ${cls}"><span class="pad-packing-bname">${name}</span><span class="pad-packing-track"><span style="width:${((100 * ms) / full).toFixed(2)}%"></span></span><span class="pad-packing-ms">${sec(ms)}</span></div>`;
  return [
    row("This packing", mine, "pad-packing-mine"),
    row("Sorted by length", sorted, "pad-packing-sorted"),
    row("No batch padding", ideal, "pad-packing-ideal"),
    row("Unpruned windows", full, "pad-packing-full"),
    `<p class="pad-packing-note">${s.durations.length} clips keep ${kept.toLocaleString("en-US")} of ${(s.durations.length * N_CTX).toLocaleString("en-US")} positions after pruning. This packing is ${(full / mine).toFixed(1)}× faster than unpruned windows${Math.abs(mine - sorted) < 0.05 ? ", the same as sorting by length" : `; sorting by length would be ${(full / sorted).toFixed(1)}×`}.</p>`,
  ].join("");
}

export interface Props {
  caption?: unknown;
}

const CAPTION = `A simulated queue of 12 clips (durations drawn log-uniformly from 1 to 29 s), pruned with a fixed margin of ${MARGIN} positions and batched four at a time. Click two clips to swap them between batches. Times are the Whisper base encoder measured on a CPU (NumPy, random weights), interpolated between measured lengths; a batch of b sequences is costed as b single runs.`;

export function render(props: Props = {}): string {
  const s = initialState();
  const caption = typeof props.caption === "string" ? props.caption : CAPTION;
  const ticks = [0, 5, 10, 15, 20, 25, 30]
    .map((t) => `<span style="left:${pct(t * 50)}">${t}${t === 30 ? " s" : ""}</span>`)
    .join("");
  return [
    `<figure class="pad-packing">`,
    `<div class="pad-packing-key"><span><i class="pad-packing-content"></i>audio</span><span><i class="pad-packing-margin"></i>kept margins</span><span><i class="pad-packing-batchpad"></i>batch padding</span></div>`,
    `<div class="pad-packing-ruler" aria-hidden="true">${ticks}</div>`,
    `<div class="pad-packing-rows" data-part="rows">${rows(s)}</div>`,
    `<div class="pad-packing-actions"><button type="button" name="arrival" disabled>Arrival order</button><button type="button" name="sorted" disabled>Sort by length</button><button type="button" name="new" disabled>New queue</button><span class="pad-packing-status" data-part="status" aria-live="polite"></span></div>`,
    `<div class="pad-packing-totals" data-part="totals" aria-live="polite">${totals(s)}</div>`,
    `<figcaption>${esc(caption)}</figcaption>`,
    `</figure>`,
  ].join("");
}
