// Writes links.json: the notes of this site and which pairs of them are linked,
// with section pages and the unwritten parts of the probability series left out.
// Run in notes/: node content/math/probability/linearity-of-expectation-experiments/snapshot.ts
import { writeFileSync } from "node:fs";
import path from "node:path";
import { corpus } from "../../../../src/site/corpus.ts";
import { noteLinks } from "../../../../src/site/map.ts";

const stub = new Set(corpus().notes.filter((n) => n.front.description?.startsWith("Placeholder:")).map((n) => `/${n.slug}`));
const links = noteLinks();
const notes = [...links.keys()].filter((u) => !stub.has(u)).sort();
const at = new Map(notes.map((u, i) => [u, i]));
const pairs = new Set<string>();
for (const from of notes) for (const to of links.get(from)!) {
  const i = at.get(from)!, j = at.get(to);
  if (j !== undefined && i !== j) pairs.add(`${Math.min(i, j)} ${Math.max(i, j)}`);
}
const list = [...pairs].map((p) => p.split(" ").map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
writeFileSync(path.join(import.meta.dirname, "links.json"), JSON.stringify({ taken: "2026-12-30", notes, links: list }));
console.log(notes.length, "notes,", list.length, "linked pairs");
