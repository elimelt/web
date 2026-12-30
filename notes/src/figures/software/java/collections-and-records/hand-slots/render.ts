// Four rows of slots. On the left the variable the list was made from, on the
// right the list. A solid arrow can replace a card, a dashed one only reads.
// What each arrow may do is checked by WriteTable.java and Cards.java.

import { arrow, slot } from "../draw.ts";

const ROWS = [
  { from: "dealt", name: "a", how: "Arrays.asList", writes: true },
  { from: "src", name: "b", how: "unmodifiableList", writes: false },
  { from: "", name: "c", how: "List.of", writes: false },
  { from: "", name: "d", how: "List.copyOf", writes: false },
];

export function render(): string {
  const rows = ROWS.map((r, i) => {
    const y = 6 + i * 46;
    const mid = y + 15;
    const left = r.from ? `<text class="sc-code" x="0" y="${mid + 4}">${r.from}</text>${arrow(41, 78, mid, "writes")}` : "";
    return `${left}${["2♥", "9♣", "K♠"].map((c, k) => slot(84 + k * 38, y, c)).join("")}${arrow(240, 203, mid, r.writes ? "writes" : "reads")}` +
      `<text class="sc-code" x="248" y="${mid + 4}">${r.name}</text><text class="sc-code" x="264" y="${mid + 4}">${r.how}</text>`;
  }).join("");
  const key = `${arrow(84, 112, 200, "writes")}<text class="sc-quiet" x="119" y="204">can replace a card</text>${arrow(236, 264, 200, "reads")}<text class="sc-quiet" x="271" y="204">can only read</text>`;
  return `<svg viewBox="0 0 380 212" role="img" aria-label="The array dealt and the list a from Arrays.asList both point at one row of three cards, and either can replace a card. src and the list b from unmodifiableList point at a second row, where src can replace a card and b can only read. The lists c from List.of and d from List.copyOf each have a row of their own that they can only read, and nothing else points at it.">${rows}${key}</svg>`;
}
