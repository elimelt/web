// Two copies of the book, before and after a name is erased and the gap is
// closed, with a line from each name's old place to its new one.

import { esc } from "#lib/format.ts";
import { HEIGHT, middle } from "../book/draw.ts";
import { type Book, NAMES, fill, letter, moveUp } from "../book/model.ts";

export const FULL = fill(NAMES);
const WIDE = 80;

const sheet = (book: Book, cell: (name: string, line: number) => string): string =>
  `<div class="hb-sheet"><ol class="hb-rows">${book.map((n, i) => `<li class="hb-row"><span class="hb-letter">${letter(i)}</span><span class="hb-cell">${n === null ? "" : cell(n, i)}</span></li>`).join("")}</ol></div>`;

export function sheetsHtml(gone: string, live: boolean): string {
  const line = FULL.indexOf(gone);
  const { book, moves, stayed } = moveUp(FULL, line);
  const to = new Map(moves.map((m) => [m.from, m.to]));
  const joins = FULL.flatMap((n, i) => {
    if (n === null || i === line) return [];
    const kind = to.has(i) ? "hm-moved" : stayed.includes(i) ? "hm-stayed" : "hm-far";
    return [`<path class="${kind}" d="M2 ${middle(i)}L${WIDE - 2} ${middle(to.get(i) ?? i)}"/>`];
  });
  const before = sheet(FULL, (n) => `<button type="button" class="hm-name${n === gone ? " hm-gone" : ""}" data-name="${esc(n)}" aria-pressed="${n === gone}" aria-label="Erase ${esc(n)}"${live ? "" : " disabled"}>${esc(n)}</button>`);
  const landed = new Set(moves.map((m) => m.to));
  const after = sheet(book, (n, i) => `<span class="hm-name${landed.has(i) ? " hm-new" : ""}">${esc(n)}</span>`);
  return `${before}<svg class="hm-joins" fill="none" stroke="currentColor" viewBox="0 0 ${WIDE} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">${joins.join("")}</svg>${after}`;
}

export function statusText(gone: string): string {
  const { moves, stayed } = moveUp(FULL, FULL.indexOf(gone));
  const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);
  if (!moves.length) return `Without ${gone}, no name has to move${stayed.length ? `: ${list(stayed.map((i) => FULL[i]!))} stay` : ""}.`;
  const moved = moves.length === 1 ? `${moves[0].name} moves up` : `${moves.length} names move up`;
  return `Without ${gone}, ${moved}${stayed.length ? ` and ${list(stayed.map((i) => FULL[i]!))} ${stayed.length > 1 ? "stay" : "stays"}` : ""}.`;
}

export function render(): string {
  return `<div class="hm-pair" data-part="pair">${sheetsHtml("apple", false)}</div>
<p class="hm-status" data-part="status" aria-live="polite">${statusText("apple")}</p>`;
}
