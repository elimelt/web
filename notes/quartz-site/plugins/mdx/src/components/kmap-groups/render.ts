// Markup for the Karnaugh map figure: the map with its minimum cover drawn
// as outlines (wrapping at the edges), and the expression the cover reads as.

import { esc } from "../../shared/format";
import { GRAY, PRESETS, contains, literals, minimize, presetById, primes, termLiterals, type Cube, type Fn } from "./model";

const X0 = 78;
const Y0 = 68;
const S = 56;
const EDGE = 7;
const COLORS = ["var(--fig-blue)", "var(--fig-orange)", "var(--fig-green)", "var(--fig-purple)", "var(--fig-red)"];

/** Minterm in row r (AB) and column c (CD) of the map. */
export const at = (r: number, c: number) => (GRAY[r] << 2) | GRAY[c];

interface Run {
  lo: number;
  hi: number;
  openLo: boolean;
  openHi: boolean;
}

// Positions 0..3 along one axis that a cube covers, as runs on a 4-cycle.
function runs(inside: (p: number) => boolean): Run[] {
  const ps = [0, 1, 2, 3].filter(inside);
  if (ps.length === 2 && ps[0] === 0 && ps[1] === 3)
    return [
      { lo: 0, hi: 0, openLo: true, openHi: false },
      { lo: 3, hi: 3, openLo: false, openHi: true },
    ];
  return [{ lo: ps[0], hi: ps[ps.length - 1], openLo: false, openHi: false }];
}

export interface Piece {
  rows: Run;
  cols: Run;
}

/** The rectangles that draw one group; a group that wraps an edge draws as two or four. */
export function pieces(c: Cube): Piece[] {
  const rowRuns = runs((r) => contains({ mask: c.mask & 12, value: c.value & 12 }, GRAY[r] << 2));
  const colRuns = runs((k) => contains({ mask: c.mask & 3, value: c.value & 3 }, GRAY[k]));
  return rowRuns.flatMap((rows) => colRuns.map((cols) => ({ rows, cols })));
}

function outline(c: Cube, i: number): string {
  const d = 5 + 4 * (i % 3);
  const color = COLORS[i % COLORS.length];
  return pieces(c)
    .map(({ rows, cols }) => {
      const x0 = cols.openLo ? X0 - EDGE : X0 + cols.lo * S + d;
      const x1 = cols.openHi ? X0 + 4 * S + EDGE : X0 + (cols.hi + 1) * S - d;
      const y0 = rows.openLo ? Y0 - EDGE : Y0 + rows.lo * S + d;
      const y1 = rows.openHi ? Y0 + 4 * S + EDGE : Y0 + (rows.hi + 1) * S - d;
      return `<rect class="km-group" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="10" style="stroke:${color};fill:${color}"/>`;
    })
    .join("");
}

const bits = (v: number) => (v >> 1).toString() + (v & 1).toString();
const show = (v: Fn[number]) => (v === "x" ? "X" : String(v));

export function map(f: Fn, terms: Cube[]): string {
  const out: string[] = [];
  out.push(`<line class="km-axis" x1="${X0 - 44}" y1="${Y0 - 44}" x2="${X0}" y2="${Y0}"/>`);
  out.push(`<text class="km-var" x="${X0 - 44}" y="${Y0 - 4}">AB</text><text class="km-var" x="${X0 - 4}" y="${Y0 - 34}" text-anchor="end">CD</text>`);
  for (let k = 0; k < 4; k++) out.push(`<text class="km-head" x="${X0 + k * S + S / 2}" y="${Y0 - 15}" text-anchor="middle">${bits(GRAY[k])}</text>`);
  for (let r = 0; r < 4; r++) out.push(`<text class="km-head" x="${X0 - 14}" y="${Y0 + r * S + S / 2 + 5}" text-anchor="end">${bits(GRAY[r])}</text>`);
  for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++) {
      const m = at(r, k);
      const x = X0 + k * S;
      const y = Y0 + r * S;
      const ab = bits(GRAY[r]);
      const cd = bits(GRAY[k]);
      out.push(
        `<g class="km-cell" data-m="${m}" data-v="${f[m]}" aria-label="ABCD = ${ab}${cd}, minterm ${m}: ${show(f[m])}">` +
          `<rect x="${x}" y="${y}" width="${S}" height="${S}"/>` +
          `<text class="km-idx" x="${x + 5}" y="${y + 13}">${m}</text>` +
          `<text class="km-val" x="${x + S / 2}" y="${y + S / 2 + 8}" text-anchor="middle">${show(f[m])}</text></g>`,
      );
    }
  terms.forEach((c, i) => out.push(outline(c, i)));
  return out.join("");
}

function term(c: Cube, i: number): string {
  const inner = c.mask === 0 ? "1" : termLiterals(c).map((l) => `<span class="km-lit${l.neg ? " km-bar" : ""}">${l.name}</span>`).join("");
  return `<span class="km-term" style="color:${COLORS[i % COLORS.length]}">${inner}</span>`;
}

export function summary(f: Fn): string {
  const { terms, essential } = minimize(f);
  const ones = f.filter((v) => v === 1).length;
  const dc = f.filter((v) => v === "x").length;
  const pis = primes(f).length;
  const lits = terms.reduce((s, c) => s + literals(c), 0);
  const expr = terms.length ? terms.map(term).join(" + ") : "0";
  const ess = essential.filter(Boolean).length;
  const stats = ones
    ? `${ones} ones${dc ? ` and ${dc} don't-cares` : ""}, ${pis} prime implicant${pis === 1 ? "" : "s"}, ${ess} of them essential. ` +
      `Minimum cover: ${terms.length} term${terms.length === 1 ? "" : "s"}, ${lits} literal${lits === 1 ? "" : "s"}. ` +
      `Sum of minterms: ${ones} term${ones === 1 ? "" : "s"}, ${4 * ones} literals.`
    : "No ones, so F = 0.";
  return `<p class="km-expr">F = ${expr}</p><p class="km-stats" aria-live="polite">${esc(stats)}</p>`;
}

export function draw(f: Fn): { map: string; summary: string } {
  return { map: map(f, minimize(f).terms), summary: summary(f) };
}

export interface Props {
  preset?: string;
}

export function render(props: Props): string {
  const p = presetById(props.preset);
  const v = draw(p.f);
  const buttons = PRESETS.map(
    (q) => `<button type="button" name="preset-${q.id}" data-preset="${q.id}" aria-pressed="${q.id === p.id}" disabled>${esc(q.label)}</button>`,
  ).join("");
  return [
    `<figure class="km" data-preset="${p.id}">`,
    `<div class="km-actions">${buttons}<button type="button" name="clear" disabled>Clear</button></div>`,
    `<svg class="km-svg" viewBox="0 0 ${X0 + 4 * S + 24} ${Y0 + 4 * S + 18}" data-part="map" role="group" aria-label="Karnaugh map">${v.map}</svg>`,
    `<div data-part="summary">${v.summary}</div>`,
    `<figcaption>Click a cell to cycle it through 0, 1 and X (don't-care). Rows are AB and columns CD, both in Gray-code order; the small number in each cell is its minterm 8A + 4B + 2C + D. The outlines are a minimum cover found by exact search over the prime implicants (fewest terms, then fewest literals); when several minimum covers exist, one is shown. A group that runs off an edge continues on the opposite edge.</figcaption>`,
    `</figure>`,
  ].join("");
}
