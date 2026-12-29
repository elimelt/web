// Markup for the hint dial: share reused against memory, with LRU and the best
// possible as rails and the hinted rule between them, or under them.

import { BEST, type Kind, LEVELS, LRU, SIZES, START, type State, gain, told } from "./model.ts";

const W = 600;
const H = 260;
const TOP = 0.7; // share at the top edge, in every state
const x = (k: number): number => ((k + 0.5) / SIZES.length) * W;
const y = (share: number): number => H - (share / TOP) * H;
const p = (v: number): string => v.toFixed(1);
const line = (row: number[]): string => row.map((s, k) => `${k ? "L" : "M"}${p(x(k))} ${p(y(s))}`).join("");
export const memory = (gib: number): string => (gib < 1024 ? `${gib} GiB` : `${gib / 1024} TiB`);

/** Area between LRU and the hint, split where they cross. */
export function areas(row: number[]): { more: string; less: string } {
  const out = { more: "", less: "" };
  for (let k = 0; k + 1 < row.length; k++) {
    const [a, b] = [row[k] - LRU[k], row[k + 1] - LRU[k + 1]];
    const at = (t: number, r: number[]) => `${p(x(k) + t * (x(k + 1) - x(k)))} ${p(y(r[k] + t * (r[k + 1] - r[k])))}`;
    const cut = a * b < 0 ? a / (a - b) : 0;
    const spans = cut ? [[0, cut, a], [cut, 1, b]] : [[0, 1, a + b]];
    for (const [s, e, sign] of spans) out[sign >= 0 ? "more" : "less"] += `M${at(s, row)}L${at(e, row)}L${at(e, LRU)}L${at(s, LRU)}Z`;
  }
  return out;
}

export const say = (kind: Kind, step: number): string => {
  const v = LEVELS[kind][step];
  if (kind === "whether") return v ? `wrong for ${v}% of requests` : "always right";
  return v === 1 ? "exact" : `off by ${v}× or more for a third of them`;
};

export function chartSvg({ kind, step }: State): string {
  const row = told(kind, step);
  const { more, less } = areas(row);
  const grid = [0, 0.2, 0.4, 0.6].map((s) => `<path fill="none" class="hd-grid" d="M0 ${p(y(s))}H${W}"/>`).join("");
  return `${grid}<path class="hd-more" d="${more}"/><path class="hd-less" d="${less}"/><path fill="none" class="hd-best" d="${line(BEST)}"/><path fill="none" class="hd-lru" d="${line(LRU)}"/><path fill="none" class="hd-told" d="${line(row)}"/>`;
}

export function gainsHtml({ kind, step }: State): string {
  return gain(kind, step)
    .map((g, k) => `<span class="${g > 0 ? "hd-up" : g < 0 ? "hd-down" : ""}">${g > 0 ? "+" : g < 0 ? "−" : ""}${Math.abs(g)}</span>`)
    .join("");
}

export const labelTop = (share: number): string => `${((y(share) / H) * 100).toFixed(1)}%`;

export function render(): string {
  const { kind, step } = START;
  const radio = (k: Kind, words: string) => `<label><input type="radio" name="hint-kind" value="${k}"${k === kind ? " checked" : ""} disabled> ${words}</label>`;
  return `<fieldset class="hd-controls"><legend>With each prompt, the server is told</legend>
<div class="hd-kinds">${radio("whether", "whether its text will be used again")}${radio("when", "when it will be used next")}</div>
<label class="hd-slider"><span>The hint is <output name="level">${say(kind, step)}</output></span><input type="range" name="step" min="0" max="${LEVELS[kind].length - 1}" step="1" value="${step}" aria-label="How wrong the hint is" aria-valuetext="${say(kind, step)}" disabled></label></fieldset>
<div class="hd-plot"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" data-part="chart" role="img" aria-label="Share of prompt tokens reused against memory, for LRU, for the hinted rule and for the best possible rule">${chartSvg(START)}</svg>
${[0.2, 0.4, 0.6].map((s) => `<small class="hd-tick" style="top:${labelTop(s)}">${s * 100}%${s === 0.6 ? " of tokens reused" : ""}</small>`).join("")}
<span class="hd-name hd-name-best" style="left:${((x(1) / W) * 100).toFixed(1)}%;top:${labelTop(BEST[1])}">best possible</span><span class="hd-name hd-name-lru" style="left:${((x(3) / W) * 100).toFixed(1)}%;top:${labelTop(LRU[3])}">LRU, no hint</span></div>
<div class="hd-axis" aria-hidden="true">${SIZES.map((g) => `<small>${memory(g)}</small>`).join("")}</div>
<div class="hd-gains" data-part="gains" role="img" aria-label="Points gained over LRU at each size">${gainsHtml(START)}</div>
<p class="hd-foot">Points gained or lost against <span class="hd-key-lru">LRU</span> by <span class="hd-key-told">LRU with the hint</span>. Chat trace, second hour.</p>`;
}
