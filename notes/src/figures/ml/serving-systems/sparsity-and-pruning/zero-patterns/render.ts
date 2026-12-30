// Three small matrices side by side, and under each what its zeros cost.

import type { Mask } from "./model.ts";

export interface Pattern {
  name: string;
  mask: Mask;
  /** Leave a gap after every so many inputs. */
  group?: number;
  facts: [string, string][];
}

const SIZE = 9;
const GAP = 4;

function matrix(p: Pattern): string {
  const shown = p.mask.map((row) => row.slice(0, 16));
  const x = (j: number) => j * SIZE + (p.group ? Math.floor(j / p.group) * GAP : 0);
  const w = x(15) + SIZE;
  const cells = shown.flatMap((row, i) => row.map((kept, j) => (kept ? `M${x(j)} ${i * SIZE}h${SIZE - 1.5}v${SIZE - 1.5}h-${SIZE - 1.5}z` : "")));
  const gone = shown.flatMap((row, i) => row.map((kept, j) => (kept ? "" : `M${x(j)} ${i * SIZE}h${SIZE - 1.5}v${SIZE - 1.5}h-${SIZE - 1.5}z`)));
  return `<div class="zp-matrix"><svg viewBox="0 0 ${w} ${16 * SIZE}" aria-hidden="true"><path class="zp-gone" d="${gone.join("")}"/><path class="zp-kept" d="${cells.join("")}"/></svg></div>`;
}

export const render = (patterns: Pattern[]): string =>
  patterns
    .map(
      (p) =>
        `<section><p class="zp-name">${p.name}</p><div class="zp-body">${matrix(p)}<dl>${p.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl></div></section>`,
    )
    .join("");
