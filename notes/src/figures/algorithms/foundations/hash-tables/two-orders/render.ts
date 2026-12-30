// The same names in two books, and the lines each search for apricot reads.

import { tracksSvg } from "../book/draw.ts";
import { type Book, NAMES, type Walk, fill, fillInOrder, letter, search, searchInOrder, tracks } from "../book/model.ts";

const WORD = "apricot";

function sheet(title: string, book: Book, walk: Walk): string {
  const last = walk.lines.at(-1)!;
  const at = book[last];
  const why = at === null ? "up to the first empty one." : `up to ${at}.`;
  const rows = book.map((name, i) => {
    const n = walk.lines.indexOf(i) + 1;
    return `<li class="hb-row${n ? " ho-read" : ""}"><span class="ho-nth">${n || ""}</span><span class="hb-letter">${letter(i)}</span><span class="hb-cell">${name ?? ""}</span></li>`;
  });
  return `<div class="ho-book"><p class="ho-title">${title}</p><div class="hb-sheet"><ol class="hb-rows">${rows.join("")}</ol>${tracksSvg(tracks(book))}</div><p class="ho-count"><b>${walk.lines.length} slots</b> read, ${why}</p></div>`;
}

export function render(): string {
  const [first, ordered] = [fill(NAMES), fillInOrder(NAMES)];
  return sheet("Linear probing", first, search(first, WORD)) + sheet("Robin Hood hashing", ordered, searchInOrder(ordered, WORD));
}
