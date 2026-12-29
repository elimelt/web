// Three readers and the first five books two models offer each of them, with
// the share of all readers who are offered the same book.
import { esc } from '#lib/format.ts';
import data from './data.json' with { type: 'json' };

type Offer = [title: string, share: number];

export const readers = data as unknown as { reader: number; recent: string[]; filled: Offer[]; every: Offer[] }[];

export const percent = (share: number): string => `${share >= 0.0995 ? Math.round(share * 100) : (share * 100).toFixed(share < 0.001 ? 2 : 1)}%`;

// A subtitle after a colon says little here and takes a line.
export const short = (title: string): string => (title.length > 40 ? title.split(': ')[0] : title);

const list = (name: string, offers: Offer[]): string =>
  `<div><p class="rl-name">List ${name}</p><ol>${offers
    .map(([title, share]) => `<li><span class="rl-title"><bdi>${esc(short(title))}</bdi><small>${percent(share)}</small></span><i><b style="width:${(share * 100).toFixed(2)}%"></b></i></li>`)
    .join('')}</ol></div>`;

export const render = (): string =>
  readers
    .map((r) => `<section><p class="rl-who"><strong>Reader ${r.reader.toLocaleString('en-US')}</strong> last liked ${r.recent.map((t) => `<cite><bdi>${esc(short(t))}</bdi></cite>`).join(', ')}</p><div class="rl-pair">${list('A', r.filled)}${list('B', r.every)}</div></section>`)
    .join('');
