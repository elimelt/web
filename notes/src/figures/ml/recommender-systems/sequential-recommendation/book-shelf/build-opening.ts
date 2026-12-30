// Writes opening.json, the state the build draws, from the shelf files.
//   node build-opening.ts

import { readFileSync, writeFileSync } from "node:fs";
import { all, open, view, type ShelfFile } from "./model.ts";

const folder = new URL("../../../../../../content/ml/recommender-systems/sequential-recommendation-experiments/", import.meta.url);
export const READERS = [34425, 45478, 38278, 1316];

export function build(): unknown {
  const files = READERS.map((r) => JSON.parse(readFileSync(new URL(`shelf-${r}.json`, folder), "utf8")) as ShelfFile);
  const first = open(files[0]);
  const v = view(first, all(first));
  return {
    readers: files.map((f) => ({ reader: f.reader, next: f.next })),
    books: first.books,
    forNext: first.forNext.map((x) => Number(x.toFixed(4))),
    view: { rank: v.rank, rows: v.rows.map((r) => ({ ...r, score: Number(r.score.toFixed(4)) })) },
    top: Number(v.rows[0].score.toFixed(4)),
  };
}

if (import.meta.main) writeFileSync(new URL("opening.json", import.meta.url), `${JSON.stringify(build())}\n`);
