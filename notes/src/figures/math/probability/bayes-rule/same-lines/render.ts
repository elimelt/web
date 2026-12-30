// Two treatments of kidney stones (Charig et al. 1986): success against the share
// of small stones among the patients. A still drawing.

export interface Group { cured: number; of: number }
export interface Treatment { key: string; name: string; small: Group; large: Group }
export const TREATMENTS: Treatment[] = [
  { key: "open", name: "open surgery", small: { cured: 81, of: 87 }, large: { cured: 192, of: 263 } },
  { key: "hole", name: "keyhole", small: { cured: 234, of: 270 }, large: { cured: 55, of: 80 } },
];

const LOW = 0.65;
const HIGH = 0.95;
const rate = ({ cured, of }: Group): number => cured / of;
const y = (r: number): number => (100 * (HIGH - r)) / (HIGH - LOW);
const pct = (r: number): string => `${Math.round(r * 100)}%`;

export function overall(t: Treatment): { share: number; rate: number } {
  const of = t.small.of + t.large.of;
  return { share: t.small.of / of, rate: (t.small.cured + t.large.cured) / of };
}
/** Success if a share x of the patients had small stones: total probability. */
export const at = (t: Treatment, x: number): number => x * rate(t.small) + (1 - x) * rate(t.large);
/** The two groups of patients put together. */
export const MIX = (() => {
  const small = TREATMENTS.reduce((s, t) => s + t.small.of, 0);
  return small / TREATMENTS.reduce((s, t) => s + t.small.of + t.large.of, 0);
})();

/** Where along the lines their names stand. */
const NAMED: Record<string, number> = { open: 0.9, hole: 0.15 };

export function render(): string {
  const lines = TREATMENTS.map((t) => `<path class="sl-${t.key}" fill="none" stroke="currentColor" d="M0 ${y(rate(t.large)).toFixed(2)}L100 ${y(rate(t.small)).toFixed(2)}"/>`).join("");
  const marks = TREATMENTS.map((t) => {
    const o = overall(t);
    return `<i class="sl-dot sl-${t.key}" style="left:${(o.share * 100).toFixed(2)}%;top:${y(o.rate).toFixed(2)}%"></i>
<span class="sl-num sl-had sl-${t.key}" style="left:${(o.share * 100).toFixed(2)}%;top:${y(o.rate).toFixed(2)}%">${pct(o.rate)}</span>
<span class="sl-name sl-${t.key}" style="left:${NAMED[t.key] * 100}%;top:${y(at(t, NAMED[t.key])).toFixed(2)}%">${t.name}</span>
<span class="sl-end sl-left sl-${t.key}" style="top:${y(rate(t.large)).toFixed(2)}%">${pct(rate(t.large))}</span><span class="sl-end sl-right sl-${t.key}" style="top:${y(rate(t.small)).toFixed(2)}%">${pct(rate(t.small))}</span>
<i class="sl-ring sl-${t.key}" style="left:${(MIX * 100).toFixed(2)}%;top:${y(at(t, MIX)).toFixed(2)}%"></i><span class="sl-num sl-${t.key}" style="left:${(MIX * 100).toFixed(2)}%;top:${y(at(t, MIX)).toFixed(2)}%">${pct(at(t, MIX))}</span>`;
  }).join("");
  const ticks = [0, 25, 50, 75, 100].map((x) => `<span style="left:${x}%">${x}%</span>`).join("");
  return `<p class="sl-under">Treatment succeeded, on a scale from 65% to 95%</p>
<p class="sl-key"><span><i class="sl-dot"></i>with the patients it had</span><span><i class="sl-ring"></i>with the mix of all 700 patients</span></p>
<div class="sl-plot" role="img" aria-label="Two rising lines, open surgery above keyhole everywhere. The mark for all open surgery patients sits near the left end of its line, the one for all keyhole patients near the right end of its own, and that one is higher: 83% against 78%. At the mix of all 700 patients, open surgery has 83% and keyhole 78%."><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="sl-mix" fill="none" stroke="currentColor" d="M${(MIX * 100).toFixed(2)} 0V100"/>${lines}</svg>${marks}</div>
<div class="sl-ticks" aria-hidden="true">${ticks}</div>
<p class="sl-under sl-x">Share of small stones among the patients treated</p>`;
}
