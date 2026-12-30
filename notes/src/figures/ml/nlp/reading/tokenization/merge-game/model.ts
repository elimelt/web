// Three merges on a handful of words: chosen ones, byte-pair encoding's, and
// the fewest symbols any three can leave, found by trying them all.

export const JOINS = 3;
export const WORDS = "resides pansies relaxes";
/** What the figure takes, so that trying everything stays instant. */
export const MOST = { words: 4, letters: 30, word: 11 };

export type Pair = [string, string];
export type Text = string[][];

/** The merges shown at first, which reach the shortest result. */
export const FIRST: Pair[] = [["r", "e"], ["s", "i"], ["e", "s"]];

export const clean = (raw: string): string[] => {
  const out: string[] = [];
  let left = MOST.letters;
  for (const w of raw.toLowerCase().match(/\p{L}+/gu) ?? []) {
    const word = Array.from(w).slice(0, Math.min(MOST.word, left)).join("");
    if (!word || out.length === MOST.words) break;
    out.push(word);
    left -= Array.from(word).length;
  }
  return out;
};

export const letters = (words: string[]): Text => words.map((w) => Array.from(w));

export const size = (text: Text): number => text.reduce((n, w) => n + w.length, 0);

/** Joins every a b, left to right, wherever both are whole symbols. */
export const join = (text: Text, [a, b]: Pair): Text =>
  text.map((w) => {
    const out: string[] = [];
    for (let i = 0; i < w.length; i++) {
      if (w[i] === a && w[i + 1] === b) {
        out.push(a + b);
        i++;
      } else out.push(w[i]);
    }
    return out;
  });

/** Every neighbouring pair with its count, in the order they first occur. */
export const pairs = (text: Text): { pair: Pair; count: number }[] => {
  const seen = new Map<string, { pair: Pair; count: number }>();
  for (const w of text) {
    for (let i = 0; i + 1 < w.length; i++) {
      const key = `${w[i]} ${w[i + 1]}`;
      const p = seen.get(key);
      if (p) p.count++;
      else seen.set(key, { pair: [w[i], w[i + 1]], count: 1 });
    }
  }
  return [...seen.values()];
};

export interface Game {
  text: Text;
  /** Each join with the symbols it saved. */
  joins: { pair: Pair; saved: number }[];
}

export const play = (words: string[], chosen: Pair[]): Game => {
  let text = letters(words);
  const joins = chosen.map((pair) => {
    const before = size(text);
    text = join(text, pair);
    return { pair, saved: before - size(text) };
  });
  return { text, joins };
};

/** Byte-pair encoding: the most frequent pair, and of equals the first. */
export const greedy = (words: string[], k = JOINS): Game => {
  let text = letters(words);
  const joins: Game["joins"] = [];
  while (joins.length < k) {
    const all = pairs(text);
    if (!all.length) break;
    const top = all.reduce((a, b) => (b.count > a.count ? b : a));
    const next = join(text, top.pair);
    joins.push({ pair: top.pair, saved: size(text) - size(next) });
    text = next;
  }
  return { text, joins };
};

export const fewest = (words: string[], k = JOINS): number => {
  let layer = new Map<string, Text>([["", letters(words)]]);
  for (let step = 0; step < k; step++) {
    const next = new Map<string, Text>();
    for (const text of layer.values()) {
      for (const { pair } of pairs(text)) {
        const t = join(text, pair);
        next.set(t.map((w) => w.join(" ")).join("|"), t);
      }
    }
    if (!next.size) break;
    layer = next;
  }
  return Math.min(...[...layer.values()].map(size));
};
