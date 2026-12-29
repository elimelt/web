// The same random corner of the ratings table twice: as the stars that were
// written in it, and as ones and zeros, where every cell says something.
import data from './data.json' with { type: 'json' };

const S = 20;
const W = data.books.length * S;
const H = data.readers.length * S;

export const filled = data.cells as [number, number, number][];

export function render(every: boolean): string {
  const at = new Map(filled.map(([r, c, stars]) => [r * 1000 + c, stars]));
  let empty = '';
  let full = '';
  for (let r = 0; r < data.readers.length; r++) {
    for (let c = 0; c < data.books.length; c++) {
      const x = c * S + S / 2;
      const y = r * S + S / 2;
      const stars = at.get(r * 1000 + c);
      if (stars) full += `<g transform="translate(${x} ${y})"><g class="rc-full"><rect x="-9" y="-9" width="18" height="18" rx="3"/><text y="5">${every ? 1 : stars}</text></g></g>`;
      else if (every) empty += `<text x="${x}" y="${y + 4.5}">0</text>`;
      else empty += `<circle cx="${x}" cy="${y}" r="1.3"/>`;
    }
  }
  const what = every
    ? `The same corner of the table. The ${filled.length} rated cells hold a 1, and all the others a 0.`
    : `A corner of the ratings table, ${data.readers.length} readers by ${data.books.length} books: ${filled.length} cells hold a rating, ${data.readers.length * data.books.length - filled.length} are empty.`;
  return `<svg viewBox="-5 -5 ${W + 10} ${H + 10}" role="img" aria-label="${what}"><g class="rc-empty">${empty}</g>${full}</svg>`;
}
