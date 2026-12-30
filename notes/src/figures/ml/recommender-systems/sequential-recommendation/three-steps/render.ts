// Drawing of the graph: books on top with their scores as bars, readers
// below. The walks that make up one book's score are orange, as thick as
// they weigh; the rest of the graph is grey.

import { esc } from "#lib/format.ts";
import { best, scores, type BookScore, type Graph, STATES } from "./model.ts";

export interface State {
  g: Graph;
  /** The reader whose books a click changes. */
  who: number;
  /** The book whose walks are drawn; null follows the best unread one. */
  focus: number | null;
}

export const START: State = { g: STATES.start, who: 0, focus: null };

const W = 420;
const H = 306;
const BASE = 92;
const BOOK_Y = 112;
const READER_Y = 268;
/** Pixels of bar per unit of score; the test finds no unread book above 0.25. */
export const SCALE = 270;

const bx = (g: Graph, b: number): number => 40 + (b * (W - 80)) / (g.books.length - 1);
const rx = (g: Graph, r: number): number => 54 + (r * (W - 108)) / (g.readers.length - 1);
export const num = (x: number): string => x.toFixed(2);

export function shown(s: State, list: BookScore[]): BookScore | null {
  const f = s.focus === null ? null : list[s.focus];
  return f && !f.liked && f.score > 0 ? f : best(list);
}

export function svg(s: State): string {
  const { g, who } = s;
  const list = scores(g);
  const top = best(list);
  const one = shown(s, list);
  const heavy = new Map<string, number>();
  for (const w of one?.walks ?? []) {
    for (const key of [`0-${w.via[0]}`, `${w.via[1]}-${w.via[0]}`, `${w.via[1]}-${one!.book}`]) heavy.set(key, (heavy.get(key) ?? 0) + w.weight);
  }
  const edge = (r: number, b: number) => `x1="${rx(g, r).toFixed(1)}" y1="${READER_Y - 13}" x2="${bx(g, b).toFixed(1)}" y2="${BOOK_Y + 13}"`;
  let grey = "";
  let orange = "";
  g.likes.forEach((row, r) =>
    row.forEach((on, b) => {
      if (!on) return;
      const h = heavy.get(`${r}-${b}`);
      if (h) orange += `<line class="ts-walk" ${edge(r, b)} stroke-width="${(1.5 + 24 * h).toFixed(1)}"/>`;
      else grey += `<line class="ts-edge" ${edge(r, b)}/>`;
    }),
  );
  const books = list
    .map((x, b) => {
      const X = bx(g, b);
      const h = x.liked ? 0 : x.score * SCALE;
      const bar = x.liked
        ? `<text class="ts-small" x="${X}" y="${BASE - 4}">read</text>`
        : `<rect class="ts-bar" x="${X - 13}" y="${(BASE - h).toFixed(1)}" width="26" height="${h.toFixed(1)}"/><text class="ts-num" x="${X}" y="${(BASE - h - 5).toFixed(1)}">${x.score ? num(x.score) : "0"}</text>`;
      const has = g.likes[who][b];
      return `<g class="ts-book${x === one ? " ts-one" : ""}${x === top ? " ts-top" : ""}${has ? " ts-has" : ""}" data-book="${b}" role="button" tabindex="0" aria-pressed="${has}" aria-label="${esc(g.books[b])}: ${has ? "remove from" : "add to"} ${esc(g.readers[who])}. ${x.liked ? "You have read it." : `Score ${num(x.score)}.`}"><rect class="ts-hit" x="${X - 33}" y="0" width="66" height="${BOOK_Y + 14}"/>${bar}<text class="ts-name" x="${X}" y="${BOOK_Y}">${esc(g.books[b])}</text></g>`;
    })
    .join("");
  const readers = g.readers
    .map((name, r) => {
      const X = rx(g, r);
      const n = g.likes[r].filter(Boolean).length;
      return `<g class="ts-reader${r === who ? " ts-who" : ""}" data-reader="${r}" role="button" tabindex="0" aria-pressed="${r === who}" aria-label="${esc(name)}, ${n} liked"><rect class="ts-hit" x="${X - 34}" y="${READER_Y - 13}" width="68" height="46"/><rect class="ts-pill" x="${X - 24}" y="${READER_Y - 13}" width="48" height="24" rx="12"/><text class="ts-name" x="${X}" y="${READER_Y + 4}">${esc(name)}</text></g>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Readers and the books they like. Bars above the books show their scores for you."><line class="ts-base" x1="6" x2="${W - 6}" y1="${BASE}" y2="${BASE}"/>${grey}${orange}${books}${readers}</svg>`;
}

export function sums(s: State): string {
  const list = scores(s.g);
  const one = shown(s, list);
  if (!one) return "No walk of three steps ends on a book you haven’t read.";
  const lines = one.walks
    .slice(0, 4)
    .map((w) => `<li><span>You, ${esc(s.g.books[w.via[0]])}, ${esc(s.g.readers[w.via[1]])}, ${esc(s.g.books[one.book])}</span> <span>${w.steps.map(num).join(" × ")} = <b>${num(w.weight)}</b></span></li>`)
    .join("");
  const rest = one.walks.length > 4 ? `<li>and ${one.walks.length - 4} more</li>` : "";
  return `<ul>${lines}${rest}</ul>`;
}

export const hint = (s: State): string => (s.who ? `Click a book to add it to the books of ${esc(s.g.readers[s.who])}, or to remove it.` : "Click a book to add it to the books of You, or to remove it. Click another reader to edit theirs.");

export function render(): string {
  return `<div class="ts-plot" data-part="plot">${svg(START)}</div>
<div class="ts-sums" data-part="sums" aria-live="polite">${sums(START)}</div>
<p class="ts-hint" data-part="hint">${hint(START)}</p>`;
}
