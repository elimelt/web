// Markup for the real traffic figure: 36 consecutive requests from each of
// three production traces as bars, blue up to where an LRU cache of the chosen
// size could reuse the prompt. data.json comes from figure_traffic.py.

import data from "./data.json" with { type: "json" };

export const SIZES = data.gib;
const NAMES: Record<string, string> = { "bailian-chat": "Chat", "bailian-coder": "Coding", "bailian-api": "API calls" };
const W = 200;
const H = 5;
const GAP = 1.6;
/** Size the figure opens on. */
export const START = 3;

const f = (x: number): string => x.toFixed(1);
export const memory = (gib: number): string => (gib < 1024 ? `${gib} GiB` : `${gib / 1024} TiB`);
export const percent = (x: number): string => `${Math.round(x * 100)}%`;

export function barsSvg(trace: number, k: number): string {
  const { rows } = data.traces[trace];
  const top = Math.max(...rows.map((r) => r[0]));
  return rows
    .map((r, i) => {
      const y = f(i * (H + GAP));
      const w = (r[0] / top) * W;
      const h = (r[1 + k] / top) * W;
      return `<rect class="rt-computed" x="${f(h)}" y="${y}" width="${f(Math.max(w - h, 0.6))}" height="${H}"/>${h ? `<rect class="rt-reused" y="${y}" width="${f(h)}" height="${H}"/>` : ""}`;
    })
    .join("");
}

export function render(): string {
  const height = f(36 * (H + GAP));
  const panels = data.traces
    .map((t, i) => {
      const top = Math.max(...t.rows.map((r) => r[0]));
      return `<div class="rt-panel"><p class="rt-head"><span>${NAMES[t.name]}</span> <span><output name="share-${i}">${percent(t.share[START])}</output> <small>over the hour</small></span></p>
<svg viewBox="0 0 ${W} ${height}" data-trace="${i}" role="img" aria-label="${NAMES[t.name]}: 36 consecutive requests; the longest prompt has ${top.toLocaleString("en-US")} tokens">${barsSvg(i, START)}</svg>
<p class="rt-foot">sent within ${t.seconds} s, the longest ${top.toLocaleString("en-US")} tokens</p></div>`;
    })
    .join("");
  return `<label class="rt-slider"><span>Memory for cached K,V <output name="size">${memory(SIZES[START])}</output></span><input type="range" name="size-step" min="0" max="${SIZES.length - 1}" step="1" value="${START}" aria-label="Memory for cached K,V" aria-valuetext="${memory(SIZES[START])}" disabled><span class="rt-ends" aria-hidden="true"><small>${memory(SIZES[0])}</small><small>${memory(SIZES.at(-1)!)}</small></span></label>
<p class="rt-key">36 prompts in a row, one bar each, as long as the prompt. <i class="rt-reused"></i> reused <i class="rt-computed"></i> computed</p>
<div class="rt-panels">${panels}</div>`;
}
