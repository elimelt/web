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

/** A slanted line in every cell whose key is no longer there. */
const hatch = (rows: number[][]): string => rows.flatMap((r, t) => r.map((x) => `M${x} ${t + 1}l1-1`)).join("");

const cells = (rows: number[][]): string => rows.flatMap((r, t) => runs(r).map(([x, n]) => `M${x} ${t}h${n}v1h-${n}z`)).join("");

function triangle(m: Method): string {
  const all = m.reads.map((_, t) => Array.from({ length: t + 1 }, (_, i) => i));
  const skipped = all.map((r, t) => r.filter((i) => !m.reads[t]!.includes(i)));
  const rest = m.keeps ? `<path class="kept" d="${cells(skipped)}"/>` : `<path class="gone" d="${cells(skipped)}"/><path class="hatch" d="${hatch(skipped)}"/>`;
  const last = m.reads[T - 1]!.length;
  return `<div><p><strong>${m.name}</strong><span>${m.looks}</span></p>
<svg viewBox="0 0 ${T} ${T}" role="img" aria-label="${m.name}: the last query reads ${last} keys, and ${held(m)} of ${T} are still in memory">${rest}<path class="read" d="${cells(m.reads)}"/></svg>
<p>${m.id === "scfa" ? `reads ${last}, its whole bucket; would have to keep` : `reads ${last}, keeps`} ${held(m)}</p></div>`;
}

export const render = (): string => `<p class="fr-key"><span><i class="read"></i>score computed</span><span><i class="kept"></i>skipped, key kept</span><span><i><svg viewBox="0 0 2 2" aria-hidden="true"><path class="gone" d="M0 0h2v2h-2z"/><path class="hatch" d="M0 1l1-1M0 2l2-2M1 2l1-1"/></svg></i>skipped, key deleted</span><span>A row is a query, the newest at the bottom. A column is a key. Counts are for the last row.</span></p>
<div class="fr-all">${METHODS.map(triangle).join("")}</div>
<p class="fr-note">SparseK's scores are from before training, and MoA's window length is an arbitrary choice.</p>`;
