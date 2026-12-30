// Three readers and the first five books two models offer each of them, with
// the share of all readers who are offered the same book.
import { esc } from '#lib/format.ts';
import data from './data.json' with { type: 'json' };

type Offer = [title: string, share: number];

export const readers = data as unknown as { reader: number; recent: string[]; filled: Offer[]; every: Offer[] }[];

export const percent = (share: number): string => (share < 0.01 ? 'under 1%' : `${Math.round(share * 100)}%`);

// A subtitle after a colon says little here and takes a line.
export const short = (title: string): string => (title.length > 40 ? title.split(': ')[0] : title);

const offer = ([title, share]: Offer): string =>
  `<li class="rl-offer"><cite class="rl-title">${esc(short(title))}</cite><span class="rl-share"><span class="rl-bar"><span class="rl-fill" style="width:${(share * 100).toFixed(2)}%"></span></span><span class="rl-number">${percent(share)}</span></span></li>`;

const list = (name: string, offers: Offer[]): string =>
  `<div><p class="rl-name">List ${name}</p><ol class="rl-offers">${offers.map(offer).join('')}</ol></div>`;

export const render = (): string =>
  readers
    .map((r, n) => `<section class="rl-reader"><p class="rl-who"><strong>Reader ${n + 1}</strong> last liked ${r.recent.map((t) => `<cite>${esc(short(t))}</cite>`).join(', ')}</p><div class="rl-pair">${list('A: stars', r.filled)}${list('B: rated or not', r.every)}</div></section>`)
    .join('');
