// The card table. A card joins its own letter, or takes a free place, or is
// thrown away with one card from every place: Misra and Gries (1982).

export type Pile = { letter: string; cards: number };

export interface Game {
  /** Two places by default; null is a free one. */
  places: (Pile | null)[];
  /** Each throw, the new card first. */
  thrown: string[][];
}

export const LETTERS = ["A", "B", "C", "D"];
/** Five As, three Bs, three Cs, two Ds. */
export const HAND = "5332";
/** The order shown when the page opens: four throws, the most 13 cards allow, and one A is left. */
export const OPENING = "ABCABCABDACDA";
/** A frequent and a rare letter end with the same number of cards. */
export const TWINS = "ABCABCABCAADD";

export function play(order: string, k = 2): Game {
  const places: (Pile | null)[] = Array(k).fill(null);
  const thrown: string[][] = [];
  for (const letter of order) {
    const own = places.find((p) => p?.letter === letter);
    const free = places.indexOf(null);
    if (own) own.cards++;
    else if (free >= 0) places[free] = { letter, cards: 1 };
    else {
      thrown.push([letter, ...places.map((p) => p!.letter)]);
      places.forEach((p, i) => {
        if (--p!.cards === 0) places[i] = null;
      });
    }
  }
  return { places, thrown };
}

/** Cards of each letter still in the hand, or null if the order isn't playable. */
export function left(hand: string, order: string): number[] | null {
  const n = LETTERS.map((l, i) => Number(hand[i]) - [...order].filter((x) => x === l).length);
  return n.some((x) => !(x >= 0)) || [...order].some((x) => !LETTERS.includes(x)) ? null : n;
}

export interface Counter {
  letter: string;
  count: number;
  /** The part of the count taken over from earlier holders. */
  inherited: number;
}

/** Space-Saving: a newcomer that finds no room takes over the smallest counter. */
export function takeOver(order: string, m = 3): Counter[] {
  const counters: Counter[] = [];
  for (const letter of order) {
    const own = counters.find((c) => c.letter === letter);
    if (own) own.count++;
    else if (counters.length < m) counters.push({ letter, count: 1, inherited: 0 });
    else {
      const least = Math.min(...counters.map((c) => c.count));
      const i = counters.findIndex((c) => c.count === least);
      counters[i] = { letter, count: least + 1, inherited: least };
    }
  }
  return counters;
}

/** The smallest of m counters; an unused one stands at 0. */
export const floorOf = (counters: Counter[], m = 3): number => (counters.length < m ? 0 : Math.min(...counters.map((c) => c.count)));
