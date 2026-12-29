// The picture every figure of this note uses: companies on the left, students
// on the right, each with its list under its name, and lines between them.
// Drawn 342 units wide, the text column of a phone, so 13 units stay 13 px there.
// The attributes give the shapes; style sheets add the colors.

import type { Pair } from "./market.ts";

export const W = 342;
const PITCH = 22;
const ROW = 58;

export const C = (c: number): string => `C${c + 1}`;
export const S = (s: number): string => `S${s + 1}`;

export interface Look {
  /** Name of the one whose list this is. */
  name: string;
  list: string[];
  boxed?: string | null;
  crossed?: string[];
  /** Names that this one would rather have, and who would rather have it. */
  wanted?: string[];
}

/** One list, its names PITCH apart, at x and with its baseline at y. */
export function listSvg({ list, boxed, crossed = [], wanted = [] }: Look, x: number, y: number, pitch = PITCH): string {
  return list
    .map((name, i) => {
      const left = x + i * pitch;
      const mid = left + 8;
      const mark =
        name === boxed
          ? `<rect class="sm-box" x="${left - 1.7}" y="${y - 14}" width="19.4" height="19" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/>`
          : crossed.includes(name)
            ? `<line class="sm-cross" stroke="currentColor" stroke-width="1.6" x1="${left - 1}" x2="${left + 17}" y1="${y - 1}" y2="${y - 8.5}"/>`
            : wanted.includes(name)
              ? `<line class="sm-want" stroke="currentColor" stroke-width="2.2" x1="${left}" x2="${left + 16}" y1="${y + 4}" y2="${y + 4}"/>`
              : "";
      return `<text font-size="13" class="sm-name${crossed.includes(name) ? " sm-off" : ""}" x="${mid}" y="${y}" text-anchor="middle">${name}</text>${mark}`;
    })
    .join("");
}

export interface Line {
  pair: Pair;
  kind: "together" | "wish" | "next";
}

const STROKE = { together: 'stroke-width="2.6"', wish: 'stroke-width="2.2" stroke-dasharray="6 4"', next: 'stroke-width="1.4" stroke-dasharray="2 4"' };

export function sidesSvg(companies: Look[], students: Look[], lines: Line[], label: string): string {
  const n = companies.length;
  const wide = n * PITCH - 4;
  const mid = (i: number) => 25 + i * ROW;
  const side = (looks: Look[], x: number) =>
    looks.map((l, i) => `<text class="sm-who" font-size="14" font-weight="650" x="${x}" y="${mid(i) - 6}">${l.name}</text>${listSvg(l, x, mid(i) + 14)}`).join("");
  const from = wide + 8;
  const to = W - wide - 9;
  const drawn = lines
    .map(({ pair: [c, s], kind }) => `<line class="sm-${kind}" stroke="currentColor" ${STROKE[kind]} data-pair="${c}${s}" x1="${from}" y1="${mid(c)}" x2="${to}" y2="${mid(s)}"/>`)
    .join("");
  const dots = companies.map((_, i) => `<circle class="sm-dot" cx="${from}" cy="${mid(i)}" r="3"/><circle class="sm-dot" cx="${to}" cy="${mid(i)}" r="3"/>`).join("");
  return `<svg class="sm-sides" viewBox="0 0 ${W} ${n * ROW - 6}" role="img" aria-label="${label}">${drawn}${dots}${side(companies, 0)}${side(students, W - wide)}</svg>`;
}

export const pairsText = (m: (number | null)[]): string =>
  m.flatMap((s, c) => (s === null || s < 0 ? [] : [`${C(c)} with ${S(s)}`])).join(", ");

/** Lights the line of the pair whose button is pointed at or focused. */
export function lightLines(root: HTMLElement): void {
  const light = (id?: string) => {
    for (const l of root.querySelectorAll<SVGElement>("line[data-pair]")) l.classList.toggle("sm-lit", l.dataset.pair === id);
  };
  const over = (event: Event) => light((event.target as Element).closest<HTMLElement>("button[data-pair]")?.dataset.pair ?? "none");
  root.addEventListener("pointerover", over);
  root.addEventListener("focusin", over);
  root.addEventListener("pointerleave", () => light("none"));
}
