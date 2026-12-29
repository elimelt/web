// The word graph: words are vertices, and two are joined when they differ in
// one letter. Components are labelled once; a ladder is a breadth-first search.

export interface WordGraph {
  words: string[];
  index: Map<string, number>;
  /** Words that are equal but for one place, filed under the word with a gap there. */
  gaps: Map<string, number[]>;
  /** For each word, the first word of its component. */
  name: Int32Array;
  size: Int32Array;
}

const gap = (w: string, i: number): string => `${w.slice(0, i)}_${w.slice(i + 1)}`;

export function* neighbors(g: WordGraph, v: number): Generator<number> {
  const w = g.words[v];
  for (let i = 0; i < w.length; i++) for (const u of g.gaps.get(gap(w, i))!) if (u !== v) yield u;
}

export function build(text: string): WordGraph {
  const words = text.trim().split("\n");
  const g: WordGraph = { words, index: new Map(words.map((w, i) => [w, i])), gaps: new Map(), name: new Int32Array(words.length).fill(-1), size: new Int32Array(words.length) };
  words.forEach((w, v) => {
    for (let i = 0; i < w.length; i++) {
      const key = gap(w, i);
      const list = g.gaps.get(key);
      if (list) list.push(v);
      else g.gaps.set(key, [v]);
    }
  });
  for (let start = 0; start < words.length; start++) {
    if (g.name[start] >= 0) continue;
    g.name[start] = start;
    const queue = [start];
    for (const u of queue) {
      for (const v of neighbors(g, u)) {
        if (g.name[v] >= 0) continue;
        g.name[v] = start;
        queue.push(v);
      }
    }
    g.size[start] = queue.length;
  }
  return g;
}

/** A shortest ladder between two words of one component, both ends included. */
export function ladder(g: WordGraph, from: number, to: number): number[] {
  const came = new Map<number, number>([[to, -1]]);
  const queue = [to];
  for (const u of queue) {
    if (u === from) break;
    for (const v of neighbors(g, u)) {
      if (came.has(v)) continue;
      came.set(v, u);
      queue.push(v);
    }
  }
  const way = [];
  for (let x = from; x !== -1; x = came.get(x)!) way.push(x);
  return way;
}

export interface End {
  word: string;
  /** Missing when the word isn't in the list. */
  name?: string;
  size?: number;
}

export interface Answer {
  ends: [End, End];
  /** Present when both words are in the list and in one component. */
  way?: string[];
}

export function ask(g: WordGraph, from: string, to: string): Answer {
  const end = (word: string): End => {
    const v = g.index.get(word);
    return v === undefined ? { word } : { word, name: g.words[g.name[v]], size: g.size[g.name[v]] };
  };
  const ends: [End, End] = [end(from), end(to)];
  if (!ends[0].name || ends[0].name !== ends[1].name) return { ends };
  return { ends, way: ladder(g, g.index.get(from)!, g.index.get(to)!).map((v) => g.words[v]) };
}
