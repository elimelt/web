// The same names in two books, and the lines each search for apricot reads.

import { tracksSvg } from "../book/draw.ts";
import { type Book, NAMES, type Walk, fill, fillInOrder, home, letter, search, searchInOrder, tracks, walked } from "../book/model.ts";

const WORD = "apricot";

function sheet(title: string, book: Book, walk: Walk): string {
  const last = walk.lines.at(-1)!;
  const at = book[last];
  const lines = (n: number) => `${n} ${n === 1 ? "line" : "lines"}`;
  const why = at === null ? `up to the first blank one.` : `up to ${at}. It is ${lines(walked(at, last))} from ${letter(home(at))}, the search ${lines(walked(WORD, last))} from ${letter(home(WORD))}.`;
  const rows = book.map((name, i) => {
    const n = walk.lines.indexOf(i) + 1;
    return `<li class="hb-row${n ? " ho-read" : ""}"><span class="ho-nth">${n || ""}</span><span class="hb-letter">${letter(i)}</span><span class="hb-cell">${name ?? ""}</span></li>`;
  });
  return `<div class="ho-book"><p class="ho-title">${title}</p><div class="hb-sheet"><ol class="hb-rows">${rows.join("")}</ol>${tracksSvg(tracks(book))}</div><p class="ho-count"><b>${walk.lines.length} lines</b> read, ${why}</p></div>`;
}

export function render(): string {
  const [first, ordered] = [fill(NAMES), fillInOrder(NAMES)];
  return sheet("As the names came", first, search(first, WORD)) + sheet("Kept in order", ordered, searchInOrder(ordered, WORD));
}
