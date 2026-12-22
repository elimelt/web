// Markup for the heap fragmentation figure. The build renders the starting
// heap and request with the controls disabled; the client redraws the three
// rows from these functions after every click.

import { esc } from "../../shared/format";
import { bumpFits, compact, copy, firstFit, freeWords, HEAP, holes, liveWords, startHeap, START_REQUEST, type Obj } from "./model";

export interface State {
  objs: Obj[];
  request: number;
  /** The last thing done, for the status line. */
  note: string;
}

export const initialState = (): State => ({ objs: startHeap(), request: START_REQUEST, note: "" });

const P = "heap-fragmentation";
const W = 640;
const X0 = 8;
const WORD = (W - 2 * X0) / HEAP;
const x = (w: number) => X0 + w * WORD;
const STRIP = 34;

function ticks(y: number): string {
  const out: string[] = [];
  for (let w = 0; w <= HEAP; w += 8)
    out.push(
      `<line class="${P}-tick" x1="${x(w)}" x2="${x(w)}" y1="${y}" y2="${y + 4}"/>`,
      `<text class="${P}-ticklbl" x="${x(w)}" y="${y + 17}" text-anchor="${w === 0 ? "start" : w === HEAP ? "end" : "middle"}">${w}</text>`,
    );
  return out.join("");
}

function objRect(o: Obj, y: number, cls: string, interactive: boolean): string {
  const x1 = x(o.start) + 1;
  const w = o.size * WORD - 2;
  const small = o.size < 3 ? ` ${P}-small` : "";
  const label = `<text class="${P}-lbl${small}" x="${x1 + w / 2}" y="${y + STRIP / 2 + 5}" text-anchor="middle">${esc(o.id)}</text>`;
  const rect = `<rect class="${P}-body" x="${x1}" y="${y}" width="${w}" height="${STRIP}" rx="3"/>`;
  if (!interactive) return `<g class="${P}-obj ${cls}">${rect}${label}</g>`;
  const desc = `Object ${o.id}, ${o.size} word${o.size > 1 ? "s" : ""} at address ${o.start}, ${o.live ? "live" : "dead"}. Press to mark it ${o.live ? "dead" : "live"}.`;
  return `<g class="${P}-obj ${cls}" data-id="${esc(o.id)}" tabindex="0" role="button" aria-pressed="${!o.live}" aria-label="${esc(desc)}">${rect}${label}</g>`;
}

function ghost(start: number, n: number, y: number): string {
  return `<rect class="${P}-ghost" x="${x(start) + 1}" y="${y + 1}" width="${n * WORD - 2}" height="${STRIP - 2}" rx="3"/><text class="${P}-ghostlbl" x="${x(start) + (n * WORD) / 2}" y="${y + STRIP / 2 + 5}" text-anchor="middle">new</text>`;
}

/** Row 1: the heap as the mutator left it, dead objects marked, holes sized, first fit for the request. */
export function freeListSvg(s: State): string {
  const y = 22;
  const h = y + STRIP + 22;
  const parts: string[] = [`<rect class="${P}-space" x="${x(0)}" y="${y}" width="${HEAP * WORD}" height="${STRIP}"/>`];
  for (const hole of holes(s.objs))
    parts.push(
      `<rect class="${P}-hole" x="${x(hole.start)}" y="${y}" width="${hole.size * WORD}" height="${STRIP}"/>`,
      `<text class="${P}-holelbl" x="${x(hole.start) + (hole.size * WORD) / 2}" y="${y - 6}" text-anchor="middle">${hole.size}</text>`,
    );
  for (const o of s.objs) parts.push(objRect(o, y, o.live ? `${P}-live` : `${P}-dead`, true));
  const at = firstFit(s.objs, s.request);
  if (at !== null) parts.push(ghost(at, s.request, y));
  parts.push(ticks(y + STRIP));
  return `<svg class="${P}-svg" viewBox="0 0 ${W} ${h}" role="group" aria-label="Heap of ${HEAP} words: ${s.objs.filter((o) => o.live).length} live objects; free holes of ${holes(s.objs).map((x) => x.size).join(", ") || "no"} words.">${parts.join("")}</svg>`;
}

function movedSvg(objs: Obj[], moved: string[], top: number, n: number, what: string): string {
  const y = 4;
  const h = y + STRIP + 22;
  const set = new Set(moved);
  const parts: string[] = [`<rect class="${P}-space" x="${x(0)}" y="${y}" width="${HEAP * WORD}" height="${STRIP}"/>`];
  parts.push(`<rect class="${P}-hole" x="${x(top)}" y="${y}" width="${(HEAP - top) * WORD}" height="${STRIP}"/>`);
  for (const o of objs) parts.push(objRect(o, y, set.has(o.id) ? `${P}-moved` : `${P}-live`, false));
  if (bumpFits(top, n)) parts.push(ghost(top, n, y));
  parts.push(ticks(y + STRIP));
  return `<svg class="${P}-svg" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(what)}">${parts.join("")}</svg>`;
}

const words = (n: number) => `${n} word${n === 1 ? "" : "s"}`;

export function freeListStats(s: State): string {
  const hs = holes(s.objs);
  const free = freeWords(s.objs);
  const largest = hs.reduce((m, h) => Math.max(m, h.size), 0);
  const at = firstFit(s.objs, s.request);
  const fit =
    at !== null
      ? `<span class="${P}-okay">First fit places ${words(s.request)} at address ${at}.</span>`
      : free >= s.request
        ? `<span class="${P}-fail">First fit fails: ${words(free)} are free, but the largest hole has ${largest}.</span>`
        : `<span class="${P}-fail">Fails: only ${words(free)} are free in all.</span>`;
  return `${words(free)} free in ${hs.length} hole${hs.length === 1 ? "" : "s"}, largest ${largest}. ${fit}`;
}

export function compactSvg(s: State): string {
  const c = compact(s.objs);
  return movedSvg(c.objs, c.moved, c.top, s.request, `After sliding compaction: live objects packed into words 0 to ${c.top}.`);
}

export function compactStats(s: State): string {
  const c = compact(s.objs);
  const fit = bumpFits(c.top, s.request) ? `then bump-allocates ${words(s.request)} at ${c.top}.` : `<span class="${P}-fail">and still cannot fit ${words(s.request)}.</span>`;
  return `Moves ${words(c.words)} (${c.moved.length} of ${c.objs.length} live objects; those below the first hole stay), ${fit}`;
}

export function copySvg(s: State): string {
  const c = copy(s.objs);
  return movedSvg(c.objs, c.moved, c.top, s.request, `After copying: all live objects in the other semispace, words 0 to ${c.top}.`);
}

export function copyStats(s: State): string {
  const c = copy(s.objs);
  const fit = bumpFits(c.top, s.request) ? `then bump-allocates ${words(s.request)} at ${c.top}.` : `<span class="${P}-fail">and still cannot fit ${words(s.request)}.</span>`;
  return `Copies all ${words(liveWords(s.objs))} of live data in one pass, ${fit} The other ${HEAP}-word semispace sits empty until the next collection.`;
}

export interface Parts {
  freeSvg: string;
  freeStats: string;
  compactSvg: string;
  compactStats: string;
  copySvg: string;
  copyStats: string;
}

export function parts(s: State): Parts {
  return { freeSvg: freeListSvg(s), freeStats: freeListStats(s), compactSvg: compactSvg(s), compactStats: compactStats(s), copySvg: copySvg(s), copyStats: copyStats(s) };
}

const CAPTION =
  "A simulated heap of 48 words. Click an object (or focus it and press Enter) to mark it dead or live; numbers above the strip are the sizes of the free holes after sweeping. Allocate commits a first-fit allocation on the free-list heap, and Compact commits the slide. The lower rows show, for the same request, the heap after a sliding compaction and after a semispace copy (objects copied in address order), with the objects each one moved in orange.";

export function render(): string {
  const s = initialState();
  const p = parts(s);
  return [
    `<figure class="${P}">`,
    `<div class="${P}-row">`,
    `<h4 class="${P}-title">Mark-sweep: free list, first fit</h4>`,
    `<div class="${P}-plot" data-part="free">${p.freeSvg}</div>`,
    `<p class="${P}-stats" data-part="freestats" aria-live="polite">${p.freeStats}</p>`,
    `<div class="${P}-ctl"><label class="${P}-req">Request <input type="number" name="request" min="1" max="${HEAP}" value="${s.request}" inputmode="numeric" disabled> words</label><button type="button" name="alloc" disabled>Allocate</button><button type="button" name="reset" disabled>Reset</button></div>`,
    `</div>`,
    `<div class="${P}-row">`,
    `<h4 class="${P}-title">Mark-compact: slide live objects down</h4>`,
    `<div class="${P}-plot" data-part="compact">${p.compactSvg}</div>`,
    `<p class="${P}-stats"><span data-part="compactstats">${p.compactStats}</span> <button type="button" name="compact" disabled>Compact</button></p>`,
    `</div>`,
    `<div class="${P}-row">`,
    `<h4 class="${P}-title">Copying: live objects to the other semispace</h4>`,
    `<div class="${P}-plot" data-part="copy">${p.copySvg}</div>`,
    `<p class="${P}-stats" data-part="copystats">${p.copyStats}</p>`,
    `</div>`,
    `<p class="${P}-status" data-part="status" aria-live="polite">${esc(s.note) || "&nbsp;"}</p>`,
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}
