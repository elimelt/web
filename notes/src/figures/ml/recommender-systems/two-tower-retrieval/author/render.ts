// Three tables laid out like a matrix product: books by authors at the left,
// authors by readers above, and what their product says in the corner.

import { AUTHORS, BOOKS, READERS, bookVector, product } from "./model.ts";

const S = 28;
const LEFT = 122;
const GAP = 24;
const TOP = 44;
const X = LEFT + AUTHORS.length * S + GAP;
const Y = TOP + AUTHORS.length * S + GAP;
const W = X + READERS.length * S + 4;
const LETTERS = ["A", "B", "C", "D"];
/** The pair whose row and column are marked: reader B and Small Gods. */
const READER = 1;
const BOOK = 4;

const cell = (x: number, y: number, on: number, kind = ""): string =>
  `<rect class="ta-cell${on ? ` ta-on${kind}` : ""}" x="${x + 1.5}" y="${y + 1.5}" width="${S - 3}" height="${S - 3}" rx="3"/><text class="${on ? "ta-one" : "ta-zero"}" x="${x + S / 2}" y="${y + 19}" text-anchor="middle">${on}</text>`;
const ring = (x: number, y: number, w: number, h: number): string => `<rect class="ta-mark" x="${x - 1}" y="${y - 1}" width="${w + 2}" height="${h + 2}" rx="5"/>`;

export function render(): string {
  const h = Y + BOOKS.length * S;
  const above = READERS.map((u, i) => u.map((on, a) => cell(X + i * S, TOP + a * S, on)).join("") + `<text x="${X + i * S + S / 2}" y="${TOP - 7}" text-anchor="middle">${LETTERS[i]}</text>`).join("");
  const left = BOOKS.map(([title, a], j) => bookVector(a).map((on, k) => cell(LEFT + k * S, Y + j * S, on)).join("") + `<text x="${LEFT - 9}" y="${Y + j * S + 19}" text-anchor="end">${title}</text>`).join("");
  const out = BOOKS.map(([, a], j) => READERS.map((u, i) => cell(X + i * S, Y + j * S, product(u, bookVector(a)), " ta-out")).join("")).join("");
  const names = AUTHORS.map((n, a) => `<text x="${X - 9}" y="${TOP + a * S + 19}" text-anchor="end">${n}</text>`).join("");
  const heads = AUTHORS.map((n, a) => `<text x="${LEFT + a * S + S / 2}" y="${Y - 7}" text-anchor="middle">${n[0]}</text>`).join("");
  const marks = ring(X + READER * S, TOP, S, AUTHORS.length * S) + ring(LEFT, Y + BOOK * S, AUTHORS.length * S, S) + ring(X + READER * S, Y + BOOK * S, S, S);
  const notes = `<text class="ta-note" x="${W - 4}" y="14" text-anchor="end">reader vectors</text><text class="ta-note" x="0" y="${Y - 7}">book vectors</text><text class="ta-note" x="${W - 4}" y="${Y - 7}" text-anchor="end">products</text>`;
  return `<svg viewBox="0 0 ${W} ${h + 3}" role="img" aria-label="At the left, six books by four authors, a 1 at each book's own author. Above, the four authors by four readers, a 1 where the reader has liked the author. In the corner their products: 1 where the reader has liked the book's author.">${above}${left}${out}${names}${heads}${marks}${notes}</svg>
<p class="ta-say"><b>Reader B</b> and <b>Small Gods</b> both have a 1 at Pratchett, so their product is 1.</p>`;
}
