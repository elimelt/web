// What the figure draws: for each note of the site its ten closest others,
// under three kinds of vectors and two ways of comparing them. compare.py in
// the note's experiments folder computes the lists; model.test.ts recomputes
// the hashed half from the similarities.

import data from "./lists.json" with { type: "json" };

export type Vectors = "hashed" | "words" | "encoder";
export type Score = "cosine" | "csls";

export interface Row {
  note: number;
  /** Where the chosen note stands in this neighbour's own ordering, 1 for closest. */
  back: number;
  /** The notes that have this neighbour among their ten. */
  listedBy: number[];
  /** A link between the two already exists. */
  linked: boolean;
}

export const IDS: string[] = data.ids;
export const TITLES: string[] = data.titles;
/** For each note, the notes it is linked with, whichever of the two holds the link. */
export const LINKED: number[][] = data.linked;
export const N = IDS.length;
export const K = 10;

const lists = data.lists as unknown as Record<string, [number, number][][]>;

const held = new Map<string, number[][]>();
/** For each note, the notes whose ten it is in. */
export function listedBy(vectors: Vectors, score: Score): number[][] {
  const key = `${vectors} ${score}`;
  let by = held.get(key);
  if (!by) {
    by = Array.from({ length: N }, () => []);
    lists[key].forEach((ten, i) => ten.forEach(([j]) => by![j].push(i)));
    held.set(key, by);
  }
  return by;
}

export function rows(note: number, vectors: Vectors, score: Score): Row[] {
  const by = listedBy(vectors, score);
  return lists[`${vectors} ${score}`][note].map(([j, back]) => ({ note: j, back, listedBy: by[j], linked: LINKED[note].includes(j) }));
}

export interface Folder {
  name: string;
  from: number;
  size: number;
}

/** The site's top folders, in the order the notes are laid out along a strip. */
export const FOLDERS: Folder[] = IDS.reduce<Folder[]>((out, id, i) => {
  const name = id.split("/")[0];
  if (out.at(-1)?.name === name) out.at(-1)!.size++;
  else out.push({ name, from: i, size: 1 });
  return out;
}, []);

/** The mark nearest to a point along a strip (0 to 1), as a note. */
export const nearest = (listedBy: number[], along: number): number =>
  listedBy.reduce((best, i) => (Math.abs(i + 0.5 - along * N) < Math.abs(best + 0.5 - along * N) ? i : best));

export const START = IDS.indexOf("hardware/digital-design/quartus-workflow");
