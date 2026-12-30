// Parts shared by this note's two still drawings.

// Drawn, because the suit characters differ from one font to the next.
const PIPS: Record<string, string> = {
  "♥": "M0 5.5C-7.5 0 -5.6 -5 -2.8 -5C-1.2 -5 0 -3.8 0 -2.6C0 -3.8 1.2 -5 2.8 -5C5.6 -5 7.5 0 0 5.5Z",
  "♠": "M0 -6C7.5 -.8 5.8 3.8 3 3.8C1.8 3.8 .9 3.2 .6 2.5L1.9 6H-1.9L-.6 2.5C-.9 3.2 -1.8 3.8 -3 3.8C-5.8 3.8 -7.5 -.8 0 -6Z",
  "♣": "M0 -6A2.7 2.7 0 0 1 2 -1.5A2.7 2.7 0 1 1 .6 2.5L1.9 6H-1.9L-.6 2.5A2.7 2.7 0 1 1 -2 -1.5A2.7 2.7 0 0 1 0 -6Z",
};

/** A card's rank and suit, 21 wide, with its middle at x and y. */
export function face(x: number, y: number, card: string): string {
  const suit = card.at(-1)!;
  const ink = suit === "♥" ? "sc-red" : "sc-black";
  return `<text class="${ink}" x="${x - 1.5}" y="${y + 5}" text-anchor="end">${card.slice(0, -1)}</text><path class="${ink}" transform="translate(${x + 6} ${y})" d="${PIPS[suit]}"/>`;
}

/** A suit on its own, to stand in a line of text. */
export function pip(suit: string): string {
  return `<svg class="sc-pip" viewBox="-7 -6.5 14 13" aria-hidden="true"><path d="${PIPS[suit]}"/></svg>`;
}

/** A slot with a card in it; x and y are its top left corner. */
export function slot(x: number, y: number, card: string, extra = ""): string {
  return `<rect class="sc-slot ${extra}" x="${x}" y="${y}" width="38" height="30" rx="3"/>${face(x + 19, y + 15, card)}`;
}

/** A straight arrow along a row, from x1 to x2. */
export function arrow(x1: number, x2: number, y: number, kind: "writes" | "reads"): string {
  const back = x2 > x1 ? -6 : 6;
  return `<path class="sc-${kind}" d="M${x1} ${y}H${x2}"/><path class="sc-head" d="M${x2 + back} ${y - 4.5}L${x2} ${y}L${x2 + back} ${y + 4.5}"/>`;
}
