// Java set semantics for the playing-card record, free of the DOM. A Card is
// equal to another when suit and rank match (the record's generated equals);
// a TreeSet uses only the reader's comparator chain, keeps the first card of
// each class of cards the chain calls equal, and drops later ones; List.sort
// is a stable sort. The test checks all of this against OpenJDK 21 runs
// recorded in collections-and-records-comparator-treeset/fixtures.json.

export const SUITS = ["HEARTS", "DIAMONDS", "CLUBS", "SPADES"] as const;
export const SUIT_GLYPH = ["♥", "♦", "♣", "♠"];
const RANK_NAME: Record<number, string> = { 1: "A", 11: "J", 12: "Q", 13: "K" };

export interface Card {
  suit: number; // ordinal in SUITS, which is also the enum's natural order
  rank: number; // 1 to 13
}

export type KeyName = "rank" | "suit";
export interface Key {
  key: KeyName;
  reversed: boolean;
}
export type Chain = Key[];

export const sameCard = (a: Card, b: Card) => a.suit === b.suit && a.rank === b.rank;
export const cardText = (c: Card) => `${RANK_NAME[c.rank] ?? c.rank}${SUIT_GLYPH[c.suit]}`;
export const cardWords = (c: Card) => `${RANK_NAME[c.rank] ? { 1: "ace", 11: "jack", 12: "queen", 13: "king" }[c.rank] : c.rank} of ${SUITS[c.suit].toLowerCase()}`;
export const isRed = (c: Card) => c.suit < 2;

/** compare(a, b) under the chain: the first key that differs decides; an empty chain calls every pair equal. */
export function compare(chain: Chain, a: Card, b: Card): number {
  for (const k of chain) {
    const d = k.key === "rank" ? a.rank - b.rank : a.suit - b.suit;
    if (d !== 0) return k.reversed ? -Math.sign(d) : Math.sign(d);
  }
  return 0;
}

/** HashSet<Card>: one copy of each card by equals, in insertion order (Java's iteration order is unspecified). */
export function hashSet(seq: Card[]): Card[] {
  const out: Card[] = [];
  for (const c of seq) if (!out.some((d) => sameCard(c, d))) out.push(c);
  return out;
}

export interface TreeResult {
  /** The set's elements in iteration (comparator) order. */
  kept: Card[];
  /** Whether each add in seq returned true. */
  added: boolean[];
  /** For each card add rejected, the element already present that compared as 0 to it. */
  dropped: { card: Card; against: Card; same: boolean }[];
}

/** TreeSet<Card>(chain): add returns false when an element comparing as 0 is already present. */
export function treeSet(chain: Chain, seq: Card[]): TreeResult {
  const kept: Card[] = [];
  const added: boolean[] = [];
  const dropped: TreeResult["dropped"] = [];
  for (const c of seq) {
    // Binary search, as the red-black tree does: the kept list is strictly increasing.
    let lo = 0;
    let hi = kept.length;
    let hit = -1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const d = compare(chain, c, kept[mid]);
      if (d === 0) {
        hit = mid;
        break;
      }
      if (d < 0) hi = mid;
      else lo = mid + 1;
    }
    if (hit >= 0) {
      added.push(false);
      dropped.push({ card: c, against: kept[hit], same: sameCard(c, kept[hit]) });
    } else {
      kept.splice(lo, 0, c);
      added.push(true);
    }
  }
  return { kept, added, dropped };
}

export function treeContains(chain: Chain, kept: Card[], probe: Card): boolean {
  return kept.some((c) => compare(chain, c, probe) === 0);
}

/** ArrayList<Card> then list.sort(chain): stable, so cards the chain ties keep their insertion order. */
export function sortedList(chain: Chain, seq: Card[]): Card[] {
  return seq
    .map((c, i) => ({ c, i }))
    .sort((x, y) => compare(chain, x.c, y.c) || x.i - y.i)
    .map((x) => x.c);
}

export const DECK: Card[] = [0, 1, 2, 3].flatMap((suit) => Array.from({ length: 13 }, (_, r) => ({ suit, rank: r + 1 })));

/** A pair of distinct cards from the deck that the chain calls equal, or null if compareTo is consistent with equals. */
export function inconsistentPair(chain: Chain, among: Card[] = DECK): [Card, Card] | null {
  for (let i = 0; i < among.length; i++)
    for (let j = i + 1; j < among.length; j++)
      if (!sameCard(among[i], among[j]) && compare(chain, among[i], among[j]) === 0) return [among[i], among[j]];
  return null;
}

/** The number of classes of cards the chain calls equal, among the given cards. */
export function classCount(chain: Chain, cards: Card[]): number {
  const reps: Card[] = [];
  for (const c of cards) if (!reps.some((r) => compare(chain, r, c) === 0)) reps.push(c);
  return reps.length;
}

/** The chain as Java source. */
export function javaExpr(chain: Chain): string {
  if (!chain.length) return "(a, b) -> 0";
  return chain
    .map((k, i) => {
      const ref = k.key === "rank" ? "Card::rank" : "Card::suit";
      if (i === 0) {
        const base = k.key === "rank" ? `Comparator.comparingInt(${ref})` : `Comparator.comparing(${ref})`;
        return k.reversed ? `${base}.reversed()` : base;
      }
      if (k.key === "rank") return k.reversed ? `.thenComparing(Comparator.comparingInt(${ref}).reversed())` : `.thenComparingInt(${ref})`;
      return k.reversed ? `.thenComparing(${ref}, Comparator.reverseOrder())` : `.thenComparing(${ref})`;
    })
    .join("\n    ");
}

// ---- Editing the chain.

export function toggleKey(chain: Chain, i: number): Chain {
  return chain.map((k, j) => (j === i ? { ...k, reversed: !k.reversed } : k));
}
export function removeKey(chain: Chain, i: number): Chain {
  return chain.filter((_, j) => j !== i);
}
export function addKey(chain: Chain, key: KeyName): Chain {
  return chain.some((k) => k.key === key) ? chain : [...chain, { key, reversed: false }];
}
export function swapKeys(chain: Chain): Chain {
  return chain.length === 2 ? [chain[1], chain[0]] : chain;
}

/** The hand the figure starts with: two sevens and two twos of different suits, and a repeated card. */
export const START_HAND: Card[] = [
  { suit: 0, rank: 7 },
  { suit: 3, rank: 2 },
  { suit: 1, rank: 12 },
  { suit: 2, rank: 7 },
  { suit: 0, rank: 2 },
  { suit: 3, rank: 13 },
  { suit: 0, rank: 7 },
  { suit: 1, rank: 5 },
];

export const START_CHAIN: Chain = [{ key: "rank", reversed: false }];

/** A random hand of n cards drawn from two decks, so a card can appear twice. */
export function dealHand(rnd: () => number, n = 8): Card[] {
  const out: Card[] = [];
  // A few ranks only, so ties under rank alone are likely.
  const all = [...Array(13)].map((_, i) => i + 1);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  const ranks = all.slice(0, 4);
  for (let i = 0; i < n; i++) out.push({ suit: Math.floor(rnd() * 4), rank: ranks[Math.floor(rnd() * ranks.length)] });
  return out;
}
