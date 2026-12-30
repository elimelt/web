// Liu et al. (2023), GPT-3.5-Turbo, 20 passages, 2,655 questions: accuracy by
// the place of the one passage that holds the answer (table 6), with nothing
// but the question and with nothing but the right passage (table 1).

export const PLACES = [1, 5, 10, 15, 20];
export const ACCURACY = [75.8, 57.2, 53.8, 55.4, 63.2];
export const NONE = 56.1;
export const ONLY = 88.3;

const W = 660;
const H = 230;
const LOW = 50;
const HIGH = 90;
const x = (place: number): number => ((place - 0.5) / 20) * W;
const y = (acc: number): number => ((HIGH - acc) / (HIGH - LOW)) * H;
const pc = (v: number, of: number): string => `${((v / of) * 100).toFixed(2)}%`;

export function render(): string {
  const line = PLACES.map((p, i) => `${i ? "L" : "M"}${x(p)} ${y(ACCURACY[i]).toFixed(1)}`).join("");
  const dots = PLACES.map((p, i) => `<i class="pm-dot" style="left:${pc(x(p), W)};top:${pc(y(ACCURACY[i]), H)}"></i>`).join("");
  const names = PLACES.map((p, i) => `<span class="pm-v ${["pm-first", "pm-second", "pm-under", "", "pm-last"][i]}" style="left:${pc(x(p), W)};top:${pc(y(ACCURACY[i]), H)}">${ACCURACY[i]}%</span>`).join("");
  const pages = Array.from({ length: 20 }, (_, i) => {
    const tried = PLACES.includes(i + 1);
    return `<span class="${tried ? "pm-tried" : "pm-page"}" style="left:${i * 5 + 0.6}%"></span>${tried ? `<b style="left:${i * 5 + 2.5}%">${i + 1}</b>` : ""}`;
  }).join("");
  return `<p class="pm-head">Questions answered correctly, on a scale from 50% to 90%</p>
<div class="pm-plot"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="pm-ref" d="M0 ${y(ONLY)}H${W}M0 ${y(NONE)}H${W}"/><path class="pm-line" d="${line}"/></svg>
<span class="pm-r" style="top:${pc(y(ONLY), H)}">${ONLY}% with the right passage alone</span>
<span class="pm-r pm-low" style="top:${pc(y(NONE), H)}">${NONE}% with no passages</span>${dots}${names}</div>
<div class="pm-pages" aria-hidden="true">${pages}</div>
<p class="pm-foot">Place of the right passage among 20. GPT-3.5-Turbo, <a href="https://arxiv.org/abs/2307.03172">Liu et al. 2023</a>, tables 1 and 6.</p>`;
}
