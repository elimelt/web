// A random corner of the ratings table, with the stars that were written in it.
import data from './data.json' with { type: 'json' };

const S = 20;
const LEFT = 32;
const TOP = 34;
const W = LEFT + data.books.length * S;
const H = TOP + data.readers.length * S;

export const filled = data.cells as [reader: number, book: number, stars: number][];

export function render(): string {
  const at = new Map(filled.map(([r, c, stars]) => [r * 1000 + c, stars]));
  let empty = '';
  let full = '';
  for (let r = 0; r < data.readers.length; r++) {
    for (let c = 0; c < data.books.length; c++) {
      const x = LEFT + c * S + S / 2;
      const y = TOP + r * S + S / 2;
      const stars = at.get(r * 1000 + c);
      if (stars) full += `<g transform="translate(${x} ${y})"><g class="rc-full"><rect class="rc-box" x="-9" y="-9" width="18" height="18" rx="3"/><text class="rc-stars" y="5">${stars}</text></g></g>`;
      else empty += `<circle cx="${x}" cy="${y}" r="1.3"/>`;
    }
  }
  const { length: readers } = data.readers;
  const { length: books } = data.books;
  const what = `A corner of the ratings table, ${readers} readers by ${books} books: ${filled.length} cells hold a rating, ${readers * books - filled.length} are empty.`;
  return `<svg viewBox="0 0 ${W + 6} ${H + 6}" role="img" aria-label="${what}"><text class="rc-axis" x="${LEFT + 4}" y="23">books</text><text class="rc-axis" transform="translate(23 ${TOP + 4}) rotate(-90)" text-anchor="end">readers</text><g class="rc-empty">${empty}</g>${full}</svg>`;
}
