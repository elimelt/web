// Markup of the bookshelf: a spine per liked book, oldest at the top left, and
// the ranking they add up to. The opening state comes from opening.json.

import { count, esc } from "#lib/format.ts";
import type { View } from "./model.ts";
import opening from "./opening.json" with { type: "json" };

export const READERS = opening.readers;
const W = 20;
const H = 104;
/** Longest title that fits a spine. */
const FIT = 18;

const clip = (t: string): string => (t.length <= FIT ? t : `${t.slice(0, FIT - 1).trimEnd()}…`);
/** Fill of a spine for its vote; 0.65 is the strongest on these four shelves. */
const depth = (vote: number): number => Math.min(1, vote / 0.65) * H;

export function spines(books: string[], forNext: number[], live: boolean): string {
  return books
    .map((title, i) => {
      const f = depth(forNext[i]);
      return `<button type="button" class="bs-book" name="book" value="${i}" title="${esc(title)}" aria-label="${esc(title)}" aria-pressed="false" tabindex="${i === books.length - 1 ? 0 : -1}"${live ? "" : " disabled"}><svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><rect class="bs-spine" width="${W}" height="${H}" rx="1.5"/>${f ? `<rect class="bs-vote" y="${(H - f).toFixed(1)}" width="${W}" height="${f.toFixed(1)}"/>` : ""}<text class="bs-title" transform="translate(6.7 6) rotate(90)">${esc(clip(title))}</text></svg></button>`;
    })
    .join("");
}

export const ordinal = (n: number): string => {
  const t = n % 100;
  return `${count(n)}${t > 10 && t < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
};

/** Bars share one scale for a reader, set by the best score with every book open. */
export function list(v: View, top: number): string {
  return v.rows
    .map((r, k) => {
      const w = Math.min(100, (100 * r.score) / top);
      return `<li class="${r.next ? "bs-next" : ""}${r.next && (r.place > k + 1 || !r.place) ? " bs-far" : ""}"><b>${r.place ? count(r.place) : "–"}</b><span>${esc(r.name)}</span><i><u style="width:${w.toFixed(1)}%"></u></i><small>${r.score.toFixed(2)}</small></li>`;
    })
    .join("");
}

export function verdict(v: View, next: string): string {
  return v.rank === null ? `No counted book adds to the score of <em>${esc(next)}</em>.` : `<em>${esc(next)}</em> comes <strong>${ordinal(v.rank)}</strong>.`;
}

export const coverText = (covered: number, n: number): string => (covered === 0 ? `all ${n} books counted` : `only the last ${n - covered === 1 ? "one" : n - covered} counted`);

export function render(): string {
  const o = opening;
  const n = o.books.length;
  const tabs = READERS.map((r, k) => `<label><input type="radio" name="reader" value="${r.reader}"${k ? "" : " checked"} disabled><span>${esc(r.next)}</span></label>`).join("");
  return `<div class="bs-tabs" role="radiogroup" aria-label="Reader, by the book they liked next"><span>The next book:</span>${tabs}</div>
<p class="bs-key">Each book is a spine, the oldest at the top left. <i></i> Blue is what it adds to the next book's score.</p>
<div class="bs-shelf" data-part="shelf" role="group" aria-label="Books this reader liked, oldest first">${spines(o.books, o.forNext, false)}</div>
<label class="bs-cover"><span>Leave out the oldest</span><input type="range" name="cover" min="0" max="${n - 1}" step="1" value="0" disabled><output name="open">${coverText(0, n)}</output></label>
<p class="bs-verdict" data-part="verdict" aria-live="polite">${verdict(o.view as View, READERS[0].next)}</p>
<ol class="bs-list" data-part="list">${list(o.view as View, o.top)}</ol>`;
}
