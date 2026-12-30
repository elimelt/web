// Markup for the draft the reader bends: six rows, the draft's chances on the
// left, the words that come out on the right, the target as a mark on both.

import { DRAWS, RULES, START, TARGET, WORDS, sum, write, type Rule } from "./model.ts";

const pc = (x: number): string => `${(x * 100).toFixed(2)}%`;
const whole = (x: number): string => `${Math.round(x * 100)}%`;

/** A chance as a slider announces it. */
export const said = (draft: number[], i: number): string => `${whole(draft[i])}, target ${whole(TARGET[i])}`;

export interface Row {
  /** Widths of the draft's bar: the part the target covers, and the rest. */
  under: string;
  over: string;
  kept: string;
  filled: string;
  share: string;
  off: boolean;
}

/** Sampling alone moves a share by a point at most: three standard deviations. */
const NOISE = 0.0105;

export function rows(draft: number[], rule: Rule): { rows: Row[]; score: string } {
  const o = write(draft, rule);
  const out = o.kept.map((k, i) => k + o.filled[i]);
  const list = WORDS.map((_, i) => ({
    under: pc(Math.min(draft[i], TARGET[i])),
    over: pc(Math.max(draft[i] - TARGET[i], 0)),
    kept: pc(o.kept[i]),
    filled: pc(o.filled[i]),
    share: whole(out[i]),
    off: Math.abs(out[i] - TARGET[i]) > NOISE,
  }));
  const miss = out.map((x, i) => Math.abs(x - TARGET[i]));
  const worst = miss.indexOf(Math.max(...miss));
  const verdict = miss[worst] > NOISE
    ? `<span class="sb-wrong">Differs from the target:</span> <i>${WORDS[worst]}</i> has ${whole(out[worst])} instead of ${whole(TARGET[worst])}.`
    : `<span class="sb-right">Matches the target</span> within the sampling error of ${DRAWS.toLocaleString("en-US")} draws.`;
  return { rows: list, score: `<b>${whole(sum(o.kept))}</b> of draft tokens accepted. ${verdict}` };
}

export function render(): string {
  const { draft, rule } = START;
  const r = rows(draft, rule);
  const body = WORDS.map((w, i) => {
    const x = r.rows[i];
    const mark = `<i class="sb-mark" style="left:${pc(TARGET[i])}"></i>`;
    return `<div class="sb-row" data-row="${i}"><span class="sb-word">${w}</span>
<div class="sb-bar sb-draft" role="slider" aria-label="Draft’s probability of ${w}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(draft[i] * 100)}" aria-valuetext="${said(draft, i)}"><i class="sb-kept" style="width:${x.under}"></i><i class="sb-over" style="width:${x.over}"></i><i class="sb-grip"></i>${mark}</div>
<div class="sb-bar sb-out"><i class="sb-kept" style="width:${x.kept}"></i><i class="sb-filled" style="width:${x.filled}"></i>${mark}</div>
<span class="sb-share${x.off ? " sb-off" : ""}">${x.share}</span><span class="sb-goal">${whole(TARGET[i])}</span></div>`;
  }).join("\n");
  const choices = RULES.map((c) => `<label><input type="radio" name="sb-rule" value="${c.id}"${c.id === rule ? " checked" : ""} disabled> ${c.label}</label>`).join("\n");
  return `<p class="sb-say">She opened the …</p>
<div class="sb-row sb-head"><span></span><span>Draft</span><span>Output</span><span class="sb-share">share</span><span class="sb-goal">target</span></div>
<div data-part="rows">${body}</div>
<div class="sb-key"><span><i class="sb-mark"></i> target’s probability</span><span><i class="sb-kept"></i> draft token, accepted</span><span><i class="sb-over"></i> draft token, rejected</span><span><i class="sb-filled"></i> replacement</span></div>
<fieldset><legend>Replacement for a rejected draft token</legend>
${choices}
</fieldset>
<p class="sb-score" data-part="score" aria-live="polite">${r.score}</p>`;
}
