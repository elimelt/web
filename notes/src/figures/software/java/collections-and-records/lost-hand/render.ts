// The hash set after the list has grown. The hand still hangs from the bucket
// its first hash named, and the new hash names another. The buckets are
// placed for the drawing: a Suit's hash, and so a card's, differs between runs.

import { arrow, face, slot } from "../draw.ts";

const X = 118;
const H = 24;
const bucketY = (k: number): number => 26 + k * H;

export function render(): string {
  const buckets = Array.from({ length: 6 }, (_, k) => `<rect class="sc-slot" x="${X}" y="${bucketY(k)}" width="30" height="${H}"/>`).join("");
  const [then, now] = [1, 4].map((k) => bucketY(k) + H / 2);
  const label = (y: number, when: string, cards: string[]) =>
    `<text class="sc-quiet" x="0" y="${y - 4}">${when}</text><text class="sc-quiet" x="0" y="${y + 14}">hash of</text>${cards.map((c, i) => face(58 + i * 26, y + 10, c)).join("")}${arrow(90, 113, y - 8, "writes")}`;
  return `<svg viewBox="0 0 380 178" role="img" aria-label="A hash set drawn as a column of six buckets. The hash of the hand when it was added, with the 2 of hearts alone, selects the second bucket, and the hand is stored there. Its cards field points at a list that now holds the 2 of hearts and the 2 of spades. The hash of those two cards selects the fifth bucket, which is empty.">
<text class="sc-code" x="${X}" y="16">table</text>${buckets}
${label(then + 8, "when added", ["2♥"])}${label(now + 8, "looked up now", ["2♥", "2♠"])}
<circle class="lh-dot" cx="${X + 15}" cy="${then}" r="3"/><path class="sc-writes" d="M${X + 15} ${then}H176"/><path class="sc-head" d="M170 ${then - 4.5}L176 ${then}L170 ${then + 4.5}"/>
<text class="sc-code" x="182" y="${then - 23}">loose</text><rect class="sc-slot" x="182" y="${then - 15}" width="62" height="30" rx="3"/><text class="sc-code" x="190" y="${then + 4}">cards</text>
${arrow(236, 290, then, "writes")}
<text class="sc-quiet" x="296" y="${then - 23}">the list</text>${slot(296, then - 15, "2♥")}${slot(334, then - 15, "2♠", "lh-new")}
<text class="sc-quiet" x="372" y="${then + 31}" text-anchor="end">added since</text></svg>`;
}
