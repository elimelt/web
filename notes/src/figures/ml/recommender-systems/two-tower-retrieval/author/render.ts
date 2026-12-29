// Three tables laid out like a matrix product: readers by authors at the left,
// authors by books above, and what their product says in the corner.

import { AUTHORS, BOOKS, READERS, bookVector, product } from "./model.ts";

const S = 27;
const LEFT = 96;
const GAP = 26;
const TOP = 116;
const X = LEFT + AUTHORS.length * S + GAP;
const Y = TOP + AUTHORS.length * S + GAP;
const LETTERS = ["A", "B", "C", "D", "E"];
/** The cell whose row and column are marked: reader B and Small Gods. */
const AT = [1, 5];

const f = (x: number): string => x.toFixed(1);
const cell = (x: number, y: number, on: number, kind = ""): string =>
  `<rect class="ta-cell${on ? ` ta-on${kind}` : ""}" x="${f(x + 1.5)}" y="${f(y + 1.5)}" width="${S - 3}" height="${S - 3}" rx="3"/>`;

export function render(): string {
  const w = X + BOOKS.length * S;
  const h = Y + READERS.length * S;
  const users = READERS.map((u, i) => u.map((on, a) => cell(LEFT + a * S, Y + i * S, on)).join("") + `<text x="${LEFT - 10}" y="${Y + i * S + 18}" text-anchor="end">reader ${LETTERS[i]}</text>`).join("");
  const items = BOOKS.map(([title, a], j) => {
    const x = X + j * S;
    return bookVector(a).map((on, k) => cell(x, TOP + k * S, on)).join("") + `<text transform="translate(${f(x + 17)} ${TOP - 8}) rotate(-50)">${title}</text>`;
  }).join("");
  const out = READERS.map((u, i) => BOOKS.map(([, a], j) => cell(X + j * S, Y + i * S, product(u, bookVector(a)), " ta-out")).join("")).join("");
  const names = AUTHORS.map((n, a) => `<text x="${X - 10}" y="${TOP + a * S + 18}" text-anchor="end">${n}</text>`).join("");
  const mark = `<rect class="ta-mark" x="${LEFT - 1}" y="${Y + AT[0] * S - 1}" width="${AUTHORS.length * S + 2}" height="${S + 2}" rx="5"/><rect class="ta-mark" x="${X + AT[1] * S - 1}" y="${TOP - 1}" width="${S + 2}" height="${AUTHORS.length * S + 2}" rx="5"/><rect class="ta-mark" x="${X + AT[1] * S - 1}" y="${Y + AT[0] * S - 1}" width="${S + 2}" height="${S + 2}" rx="5"/>`;
  const notes = `<text class="ta-note" x="0" y="${TOP + 2 * S + 5}">book vectors</text><text class="ta-note" x="${LEFT + 2 * S}" y="${h + 20}" text-anchor="middle">reader vectors</text><text class="ta-note" x="${X + 4 * S}" y="${h + 20}" text-anchor="middle">their products</text>`;
  return `<svg viewBox="0 0 ${w + 58} ${h + 26}" role="img" aria-label="At the left, five readers by the four authors they have liked. Above, the four authors by eight books. In the corner, five readers by eight books, filled where the reader has liked the book's author.">${users}${items}${out}${names}${mark}${notes}</svg>`;
}
