// Six still triangles: a row for each query, a column for each key.

import { held, type Method, METHODS, T } from "./model.ts";

/** Neighbouring cells of a row become one rectangle. */
function runs(cells: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const i of cells) {
    const last = out.at(-1);
    if (last && last[0] + last[1] === i) last[1]++;
    else out.push([i, 1]);
  }
  return out;
}

/** A line under the triangle. Keys thrown away leave an empty space above it. */
const floor = `M0 ${T - 0.07}h${T}`;

const cells = (rows: number[][]): string => rows.flatMap((r, t) => runs(r).map(([x, n]) => `M${x} ${t}h${n}v1h-${n}z`)).join("");

function triangle(m: Method): string {
  const all = m.reads.map((_, t) => Array.from({ length: t + 1 }, (_, i) => i));
  const last = m.reads[T - 1]!.length;
  return `<div><p><strong>${m.name}</strong><span>${m.looks}</span></p>
<svg viewBox="0 0 ${T} ${T}" role="img" aria-label="${m.name}: the last query reads ${last} keys, and ${held(m)} of ${T} are still in memory"><path class="${m.keeps ? "kept" : "gone"}" d="${m.keeps ? cells(all) : floor}"/><path class="read" d="${cells(m.reads)}"/></svg>
<p>reads ${last}, ${m.id === "scfa" ? "would keep" : "keeps"} ${held(m)}</p></div>`;
}

export const render = (): string => `<p class="fr-key"><span><i class="read"></i>score computed</span><span><i class="kept"></i>skipped, key kept</span><span><i class="gone"></i>skipped, key thrown away</span><span>A row is a query, the newest at the bottom. A column is a key. Counts are for the last row.</span></p>
<div class="fr-all">${METHODS.map(triangle).join("")}</div>`;
