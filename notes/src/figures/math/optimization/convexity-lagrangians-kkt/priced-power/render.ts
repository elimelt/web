// Markup for the priced power figure. Above: each channel is a column of noise
// with its power on top, and one line across them, 1/price high. Below: what
// the division carries, and what the price says nobody can carry more than.

import { NAMES, NOISE, START, UNIT, carried, ceiling, missed, unspent, type State } from "./model.ts";

/** The tallest column: all the power on the noisiest channel. */
export const TALL = 3;
/** The right end of the lower scale, above every ceiling the line can reach. */
export const WIDE = 2.3;

export const up = (height: number): string => `${((height / TALL) * 100).toFixed(3)}%`;
const along = (v: number): string => `${((v / WIDE) * 100).toFixed(3)}%`;
const two = (n: number): string => (n / UNIT).toFixed(2);

export const channelText = (s: State, i: number): string => `${two(s.power[i])} units, misses ${missed(s)[i].toFixed(3)}`;
export const priceText = (price: number): string => `price ${price.toFixed(2)}, line ${(1 / price).toFixed(2)} high`;

export function verdict(s: State): string {
  const c = carried(s.power);
  const top = ceiling(s.price);
  const gap = top - c;
  const by = gap < 0.001 ? "less than 0.001" : `at most ${gap.toFixed(3)}`;
  return `This division carries <b>${c.toFixed(3)}</b>. At price ${s.price.toFixed(2)} no division carries more than <b class="pp-top">${top.toFixed(3)}</b>, so it is ${by} short of the best.`;
}

export function scale(s: State): string {
  const c = carried(s.power);
  let at = c;
  const pieces = missed(s)
    .map((m, i) => {
      const left = at;
      at += m;
      // A letter needs about 4% of the width.
      return m < 0.0005 ? "" : `<i class="pp-piece" style="left:${along(left)};width:${along(m)}">${m / WIDE > 0.04 ? (NAMES[i] ?? (m / WIDE > 0.15 ? "unspent" : "–")) : ""}</i>`;
    })
    .join("");
  const top = ceiling(s.price);
  // On a phone, the words need about 27% of the width and the number 13%; the sentence below has both.
  return `<i class="pp-carried" style="width:${along(c)}">${c / WIDE > 0.27 ? `<span>carried ${c.toFixed(3)}</span>` : c / WIDE > 0.13 ? `<span>${c.toFixed(3)}</span>` : ""}</i>${pieces}<i class="pp-ceiling" style="left:${along(top)}"><span>ceiling ${top.toFixed(3)}</span></i>`;
}

export function render(s: State = START): string {
  const miss = missed(s).map((m) => m.toFixed(3));
  const spare = unspent(s.power);
  const columns = NAMES.map((name, i) => {
    const x = s.power[i] / UNIT;
    return `<div class="pp-col" data-i="${i}"><b>${name}</b><i class="pp-noise" style="height:${up(NOISE[i])}"></i><i class="pp-power" style="bottom:${up(NOISE[i])};height:${up(x)}"></i><span class="pp-grip" data-grip="${i}" style="bottom:${up(NOISE[i] + x)}" role="slider" aria-orientation="vertical" aria-label="Power for channel ${name}, noise ${NOISE[i]}" aria-valuemin="0" aria-valuemax="1" aria-valuenow="${x}" aria-valuetext="${channelText(s, i)}"></span></div>`;
  }).join("");
  const row = (name: string, part: string, cells: string[], last: string) =>
    `<div class="pp-row pp-of-${part}"><span>${name}</span>${cells.map((c) => `<span data-cell="${part}">${c}</span>`).join("")}<span></span><span data-cell="${part}">${last}</span></div>`;
  return `<div class="pp-stage"><div class="pp-cols"><span></span>${columns}<span></span><div class="pp-col pp-spare"><b>unspent</b><i class="pp-power" data-part="spare" style="bottom:0;height:${up(spare / UNIT)}"></i></div></div>
<div class="pp-line" data-part="line" style="bottom:${up(1 / s.price)}"><div class="pp-rail"><span class="pp-tag" data-part="price" role="slider" aria-orientation="vertical" aria-label="Price of power" aria-valuemin="0.5" aria-valuemax="2" aria-valuenow="${(1 / s.price).toFixed(3)}" aria-valuetext="${priceText(s.price)}">price <b>${s.price.toFixed(2)}</b></span></div></div></div>
${row("noise", "noise", NOISE.map((a) => a.toFixed(2)), "")}
${row("power", "power", s.power.map(two), two(spare))}
${row("missed", "missed", miss.slice(0, 4), miss[4])}
<div class="pp-scale" data-part="scale">${scale(s)}</div>
<p class="pp-verdict" data-part="verdict" aria-live="polite">${verdict(s)}</p>`;
}
