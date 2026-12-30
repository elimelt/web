// The disk seen from above: twelve sectors in a ring, file A's map in the
// middle, and an arrow from each entry of the map to a sector.

import { esc } from "#lib/format.ts";
import { DISK, PAGES, read, start, type Page, type Result, type State } from "./model.ts";

const HALF = 184;
const OUTER = 172;
const INNER = 98;
const MIDDLE = 137;
/** Where the entries of the map sit, and where their arrows begin and end. */
const ENTRY = 44;
const FROM = 57;
const TO = 90;
const turn = 2 * Math.PI;

const n1 = (v: number) => String(Math.round(v * 10) / 10);
const polar = (angle: number, r: number): [number, number] => [r * Math.sin(angle), -r * Math.cos(angle)];
export const spot = (sector: number, r: number): [number, number] => polar((sector / DISK.length) * turn, r);
const pair = (p: [number, number]) => p.map(n1).join(" ");
const entryAngle = (page: number) => (page / PAGES) * turn;

/** How far an arrow turns, clockwise, from its entry to an angle: the shorter way. */
const turned = (page: number, to: number) => ((((to - entryAngle(page) + turn / 2) % turn) + turn) % turn) - turn / 2;

/** How far an arrow stands aside when others point at the same sector. */
export function shift(map: (number | null)[], page: number): number {
  const same = map.flatMap((s, i) => (s === map[page] ? [i] : []));
  // The one that comes furthest clockwise lands first, so that none of them cross.
  same.sort((i, j) => turned(j, (map[page]! / DISK.length) * turn) - turned(i, (map[page]! / DISK.length) * turn));
  return (same.indexOf(page) - (same.length - 1) / 2) * 0.12;
}

/** Leaves its entry, turns the shorter way round the middle, and ends at its sector. */
export function arrowPath(page: number, sector: number, aside: number): string {
  const a = entryAngle(page);
  const b = (sector / DISK.length) * turn + aside;
  const by = turned(page, b);
  const steps = 24;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const eased = t * t * (3 - 2 * t);
    return pair(polar(a + by * eased, FROM + (TO - FROM) * t));
  });
  return `M${points.join("L")}`;
}

function wedge(sector: number): string {
  const half = turn / DISK.length / 2;
  const a = (sector / DISK.length) * turn;
  const [p, q, r, s] = [polar(a - half, OUTER), polar(a + half, OUTER), polar(a + half, INNER), polar(a - half, INNER)].map(pair);
  return `M${p}A${OUTER} ${OUTER} 0 0 1 ${q}L${r}A${INNER} ${INNER} 0 0 0 ${s}Z`;
}

const SCRIBBLE = "M-19 3 -13 -5 -11 5 -5 -6 -3 5 3 -6 5 5 11 -5 13 5 19 -3";

export function sectors(state: State): string {
  return DISK.map((s, i) => {
    const [x, y] = spot(i, MIDDLE).map(n1);
    const smudged = state.smudged.has(i);
    const name = s.label === "free" ? "a free sector" : `page ${s.label[1]} of file ${s.label[0]}`;
    const label = smudged
      ? `<path class="ad-smudge" d="${SCRIBBLE}" fill="none" />`
      : `<text class="ad-label" y="4" text-anchor="middle">${s.label}</text>`;
    return `<g class="ad-sector ${s.label[0] === "A" ? "ad-a" : ""}" data-sector="${i}" role="button" tabindex="0" aria-pressed="${smudged}" aria-label="Damage the label of ${name}">
<path class="ad-wedge" d="${wedge(i)}" />
<g transform="translate(${x} ${y})"><g transform="translate(0 -10)"><rect class="ad-tag" x="-22" y="-9" width="44" height="18" rx="3" />${label}</g><text class="ad-data" y="17" text-anchor="middle">${esc(s.data.trim())}</text></g></g>`;
  }).join("");
}

export function arrows(state: State): string {
  const pages = read(state).pages;
  return state.map
    .map((s, page) => {
      const wrong = state.check && pages[page].how !== "map";
      const aside = s === null ? 0 : shift(state.map, page);
      const [hx, hy] = s === null ? polar(entryAngle(page), FROM + 6) : polar((s / DISK.length) * turn + aside, TO - 3);
      const [ex, ey] = polar(entryAngle(page), ENTRY);
      const line = s === null ? "" : `<path class="ad-line" d="${arrowPath(page, s, aside)}" fill="none" marker-end="url(#ad-tip)" />`;
      const where = s === null ? "nowhere" : `sector ${s + 1}, ${state.smudged.has(s) ? "label damaged" : `labelled ${DISK[s].label}`}`;
      return `<g class="ad-arrow ${wrong ? "ad-wrong" : ""}" data-page="${page}" role="slider" tabindex="0" aria-label="Arrow for page ${page + 1}" aria-valuemin="1" aria-valuemax="${DISK.length}" aria-valuenow="${(s ?? 0) + 1}" aria-valuetext="${where}">
${line}<circle class="ad-hit" cx="${n1(hx)}" cy="${n1(hy)}" r="17" /><circle class="ad-entry" cx="${n1(ex)}" cy="${n1(ey)}" r="11.5" /><text x="${n1(ex)}" y="${n1(ey + 4)}" text-anchor="middle">${page + 1}</text></g>`;
    })
    .join("");
}

const HOW: Record<Page["how"], string> = { map: "by its arrow", scan: "by the scan", unchecked: "not checked", lost: "lost" };

export function rows(r: Result): string {
  return r.pages.map((p, i) => `<li class="ad-${p.how}"><span>${i + 1}</span><code>${p.data === null ? "" : esc(p.data)}</code><span>${HOW[p.how]}</span></li>`).join("");
}

export function readout(r: Result): string {
  const total = r.followed + r.scanned;
  return `<b>${total} sectors read.</b> ${r.scanned ? `${r.followed} for the arrows and ${r.scanned} for a scan of the whole disk.` : "One for each arrow."}`;
}

export function render(): string {
  const s = start();
  const r = read(s);
  const box = `${-HALF} ${-HALF} ${2 * HALF} ${2 * HALF}`;
  return `<div class="ad-disk"><svg viewBox="${box}" data-part="disk" role="group" aria-label="A disk of twelve sectors, with the page map of file A in the middle">
<defs><marker id="ad-tip" viewBox="0 0 8 8" refX="3" refY="4" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0.5 8 4 0 7.5z" /></marker></defs>
<g data-part="sectors">${sectors(s)}</g>
<circle class="ad-turn ${r.scanned ? "ad-on" : ""}" data-part="turn" r="${OUTER + 6}" fill="none" transform="rotate(-90)" />
<text class="ad-name" y="-2" text-anchor="middle">A’s</text><text class="ad-name" y="12" text-anchor="middle">map</text>
<g data-part="arrows">${arrows(s)}</g></svg></div>
<div class="ad-side"><p class="ad-head">File A, as it is read</p>
<ol data-part="rows">${rows(r)}</ol>
<p class="ad-count" data-part="readout" aria-live="polite">${readout(r)}</p>
<label class="ad-check"><input type="checkbox" name="check" checked disabled /> Check the label under each arrow</label>
<p class="ad-buttons"><button type="button" data-part="scribble" disabled>Make every arrow wrong</button> <button type="button" data-part="rebuild" disabled>Rebuild the map from the labels</button></p></div>`;
}
