// One set of keys and heights drawn twice, with the same search in both: as stacked lists above, as a tree below.

import { PAINT, listSearch, treeOf } from "../model.ts";

export const KEYS = [4, 9, 13, 21, 26, 30, 37, 42, 55, 61, 78, 90];
export const HEIGHTS = [2, 1, 3, 1, 1, 2, 2, 1, 4, 1, 1, 3];
export const TARGET = 7;

const STEP = 27.3;
const X0 = 35;
const x = (k: number): number => X0 + k * STEP;
const CELL = 19;
const BASE = 104;
const y = (level: number): number => BASE - level * CELL;
const DOWN = 34;
const TREE = 156;
const top = Math.max(...HEIGHTS);

const LINK = `class="link" fill="none" stroke="${PAINT.line}"`;
const WALK = `class="walk" fill="none" stroke="${PAINT.search}" stroke-width="2.5"`;
const TEXT = `text-anchor="middle" font-size="11.5" font-family="sans-serif"`;

function list(): string {
  const visits = listSearch(HEIGHTS, TARGET);
  const lit = new Set(visits.filter((v) => v.moved).map((v) => `${v.key} ${v.level}`));
  const asked = new Set(visits.map((v) => `${v.key} ${v.level}`));
  const out: string[] = [];
  const cell = (k: number, level: number, kind: "head" | "on" | "asked" | "off") =>
    `<rect class="${kind}" fill="${{ head: PAINT.line, on: PAINT.search, asked: PAINT.paper, off: PAINT.paper }[kind]}" stroke="${kind === "on" || kind === "asked" ? PAINT.search : PAINT.line}" stroke-width="${kind === "asked" ? 2 : 1}" x="${x(k) - 7}" y="${y(level) + 1}" width="14" height="${CELL - 2}" />`;
  for (let level = 1; level <= top; level++) {
    const mid = y(level) + CELL / 2;
    const at = [-1, ...HEIGHTS.keys()].filter((k) => k < 0 || HEIGHTS[k] >= level);
    out.push(`<path ${LINK} d="M${x(-1)} ${mid}H${x(at[at.length - 1])}" />`);
    // The part of the level the search walks, and the arrow to the key that stops it.
    const walked = visits.filter((v) => v.level === level);
    const from = [...visits].reverse().find((v) => v.moved && v.level > level)?.key ?? -1;
    if (walked.length) {
      const to = walked[walked.length - 1].key;
      out.push(`<path ${WALK} d="M${x(from)} ${mid}H${x(to) - 9}" /><path class="tip" fill="${PAINT.search}" d="M${x(to) - 8} ${mid}l-6 -3.5v7z" />`);
    }
  }
  for (let level = 1; level <= top; level++) out.push(cell(-1, level, "head"));
  HEIGHTS.forEach((h, k) => {
    for (let level = 1; level <= h; level++) out.push(cell(k, level, lit.has(`${k} ${level}`) || k === TARGET ? "on" : asked.has(`${k} ${level}`) ? "asked" : "off"));
  });
  return out.join("");
}

function tree(): string {
  const t = treeOf(HEIGHTS);
  const path = new Set<number>();
  for (let k = TARGET; k >= 0; k = t.parent[k]) path.add(k);
  const cy = (k: number) => TREE + (t.depth[k] - 1) * DOWN;
  const edge = (k: number) => `<path ${path.has(k) ? WALK : LINK} d="M${x(k)} ${cy(k)}L${x(t.parent[k])} ${cy(t.parent[k])}" />`;
  const below = [...KEYS.keys()].filter((k) => t.parent[k] >= 0).sort((a, b) => Number(path.has(a)) - Number(path.has(b)));
  return below.map(edge).join("") + KEYS.map((key, k) => `<circle class="${path.has(k) ? "on" : ""}" fill="${PAINT.paper}" stroke="${path.has(k) ? PAINT.search : PAINT.line}" stroke-width="${path.has(k) ? 2.5 : 1}" cx="${x(k)}" cy="${cy(k)}" r="11.5" /><text ${TEXT} class="${path.has(k) ? "on" : ""}" x="${x(k)}" y="${cy(k) + 4}">${key}</text>`).join("");
}

export function render(): string {
  const names = KEYS.map((key, k) => `<text ${TEXT} class="${k === TARGET ? "sought" : ""}" x="${x(k)}" y="${BASE + 14}">${key}</text>`).join("");
  return `<svg viewBox="0 24 350 282" role="img" aria-label="Twelve keys as a skip list and as a tree. In both, the search for ${KEYS[TARGET]} examines 55, 13, 30, 37 and 42.">${list()}${names}${tree()}</svg>
<p class="st-cap">Twelve keys with the heights drawn for them. Above is the skip list. Below is the tree with the tallest key of each stretch on top, or the smallest of equally tall ones. The search for ${KEYS[TARGET]} is in <span>orange</span>.</p>`;
}
