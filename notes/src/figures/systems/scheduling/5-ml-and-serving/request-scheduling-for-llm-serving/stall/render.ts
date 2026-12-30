// Markup for the stall: ten requests as rows, time to the right, one cell per
// pass a request is in, and the longest gap between tokens drawn over all rows.

import { count } from "#lib/format.ts";
import { LONG, SLICE, simulate, summarize } from "./model.ts";

/** Seconds shown, counted from the arrival of the long prompt. */
export const FROM = -0.55;
export const TO = 1.15;
/** Cuts can be made every so many tokens. */
export const STEP = 256;
const PROMPT = SLICE[LONG].prompt;
const ZERO = SLICE[LONG].arrival;
export const PLACES = Array.from({ length: Math.ceil(PROMPT / STEP) - 1 }, (_, i) => (i + 1) * STEP);

const x = (t: number): number => (t - ZERO - FROM) * 1000;
const W = (TO - FROM) * 1000;
const pct = (t: number): string => ((x(t) / W) * 100).toFixed(2);

export function rowSvg(row: number, res: ReturnType<typeof simulate>): string {
  const out: string[] = [];
  const wait = x(SLICE[row].arrival);
  const start = res.iterations.find((it) => it.who.some(([r]) => r === row))!.start;
  if (x(start) > 0 && x(start) - wait > 1) out.push(`<line class="ls-wait" x1="${Math.max(0, wait).toFixed(1)}" x2="${x(start).toFixed(1)}" y1="8" y2="8"/>`);
  for (const it of res.iterations) {
    const me = it.who.find(([r]) => r === row);
    if (!me || x(it.end) <= 0 || x(it.start) >= W) continue;
    const a = Math.max(0, x(it.start));
    const b = Math.min(W, x(it.end));
    const [cls, y, h] = me[1] === 0 ? ["ls-write", 4, 8] : [row === LONG ? "ls-doc" : "ls-read", 0, 16];
    out.push(`<rect class="${cls}" x="${a.toFixed(1)}" y="${y}" width="${(b - a).toFixed(1)}" height="${h}"/>`);
  }
  return out.join("");
}

export interface View {
  rows: string[];
  left: string;
  width: string;
  /** How many rows, from the top, the frame of the longest gap covers. */
  frozen: number;
  gap: string;
  first: string;
  tenth: string;
  pieces: number;
}

export function view(cuts: number[]): View {
  const res = simulate(cuts);
  const s = summarize(cuts, res);
  return {
    rows: SLICE.map((_, i) => rowSvg(i, res)),
    left: pct(s.maxGapAt - s.maxGap),
    width: ((s.maxGap * 1e5) / W).toFixed(2),
    frozen: 1 + Math.max(...res.gaps.filter((g) => g.t === s.maxGapAt && g.gap > s.maxGap - 1e-9).map((g) => g.req)),
    gap: `${Math.round(s.maxGap * 1000)} ms`,
    first: `${s.ttft.toFixed(2)} s`,
    tenth: `${(res.first[9] - SLICE[9].arrival).toFixed(2)} s`,
    pieces: s.chunks,
  };
}

/** Rows are 16px high and 5px apart; the band stands 4px off the last one. */
export const bandHeight = (rows: number): string => `${rows * 21 + 4}px`;

export function render(): string {
  const v = view([]);
  const edges = [0, ...PLACES, PROMPT];
  const cells = edges
    .slice(1)
    .map((e, i) => `<i style="flex:${e - edges[i]}"></i>${e < PROMPT ? `<button type="button" data-cut="${e}" aria-pressed="false" aria-label="Split after ${count(e)} tokens" disabled></button>` : ""}`)
    .join("");
  const rows = v.rows
    .map((r, i) => `<span class="ls-name${i === LONG ? " ls-long" : ""}">${i + 1}</span><svg viewBox="0 0 ${W} 16" preserveAspectRatio="none" data-row="${i}" aria-hidden="true">${r}</svg>`)
    .join("");
  const ticks = [0, 0.5, 1].map((t) => `<span style="left:${(((t - FROM) / (TO - FROM)) * 100).toFixed(2)}%">${t ? `${t} s` : "9 arrives"}</span>`).join("");
  return `<p class="ls-lead"><span>Request 9’s prompt, ${count(PROMPT)} tokens. <span class="ls-how">Click the bar to split it into chunks. The other nine prompts stay whole.</span></span></p>
<div class="ls-prompt">${cells}</div>
<p class="ls-score" aria-live="polite"><span>Longest gap between tokens <output name="gap">${v.gap}</output></span><span>First token of request 9 after <output name="first">${v.first}</output>, of 10 after <output name="tenth">${v.tenth}</output></span></p>
<div class="ls-plot"><div class="ls-rows">${rows}</div><div class="ls-over"><div class="ls-band" data-part="band" style="left:${v.left}%;width:${v.width}%;height:${bandHeight(v.frozen)}"></div></div>
<div class="ls-axis" aria-hidden="true">${ticks}</div></div>
<p class="ls-key"><span><i class="ls-kw"></i> decode, one token</span> <span><i class="ls-kr"></i> prefill</span> <span><i class="ls-kd"></i> prefill of request 9</span> <span><i class="ls-kq"></i> waiting</span> <span><i class="ls-kg"></i> longest gap</span></p>`;
}
