// Markup: three columns (retrieval, ranking, shown), each a stage's controls
// over a bin of 100 slots. A reader owns one slot, the same in every bin.

import { esc, count } from "#lib/format.ts";
import data from "./readers.json" with { type: "json" };
import { KEPT, RANKERS, SOURCES, START, bin, counts, place } from "./model.ts";
import type { Reader, Setting } from "./model.ts";

export const readers = data as Reader[];
export const FIRST = data.findIndex((r) => "first" in r);
const PITCH = 8.8;
const LEFT = 10;
/** Thickness of the stream for 100 readers, and where the bins begin. */
const FULL = 26;
const BINS = 50;
const f = (x: number): string => String(Math.round(x * 100) / 100);

export const slot = (i: number): { x: number; y: number } => ({
  x: LEFT + (i % 10) * PITCH,
  y: BINS + 4 + Math.floor(i / 10) * PITCH,
});

/** A band from the top left that turns down into bin b. */
function drop(b: number, from: number, y: number, t: number): string {
  if (t <= 0) return "";
  const mid = b * 100 + 49.6;
  const l = mid - t / 2;
  const r = mid + t / 2;
  const end = BINS - 3;
  const k = 7;
  return `M${f(from)} ${f(y)}H${f(r - k)}Q${f(r)} ${f(y)} ${f(r)} ${f(y + k)}V${end}H${f(l)}V${f(y + t + 3)}Q${f(l)} ${f(y + t)} ${f(l - 3)} ${f(y + t)}H${f(from)}Z`;
}

/** The stream of readers. Whoever is dropped leaves from its underside. */
export function stream(c: number[]): string {
  const [a, b, s] = c.map((n) => (n / 100) * FULL);
  const y = 4;
  return `<path class="rw-s2" d="${drop(2, 0, y, s)}"/><path class="rw-s1" d="${drop(1, 0, y + s, b)}"/><path class="rw-s0" d="${drop(0, 0, y + s + b, a)}"/>`;
}

const SAY = { als: "taste", pop: "+ bestsellers", recent: "+ last few" };
const RANK = { plain: "simple", trained: "trained", perfect: "perfect" };

function choice(name: string, label: string, options: [string, string][], on: string): string {
  const items = options
    .map(([v, t]) => `<label><input type="radio" name="rw-${name}" value="${v}"${v === on ? " checked" : ""} disabled><span>${t}</span></label>`)
    .join("");
  return `<fieldset class="rw-${name}"><legend>${label}</legend>${items}</fieldset>`;
}

export const said = (c: number[]): [string, string, string] => [`${c[0]}`, `${c[1]}`, `${c[2]}`];

const listed = (a: string[]): string => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);

export function story(i: number, s: Setting): string {
  const r = readers[i];
  const p = place(r, s);
  const where =
    p < 0
      ? `<b class="rw-t0">Lost at retrieval:</b> not among the ${count(s.kept)}.`
      : p < 10
        ? `<b class="rw-t2">Shown</b>, in place ${p + 1}.`
        : `<b class="rw-t1">Lost at ranking:</b> the ranker put it in place ${count(p + 1)}.`;
  return `<p>The circled reader last liked ${listed(r.last.map((t) => `<cite>${esc(t)}</cite>`))}, then <cite>${esc(r.next)}</cite>. ${where}</p>
<p class="rw-ranks">Of all the books this reader hasn't rated, it comes ${ordinal(r.als)} by long-term taste and ${ordinal(r.recent)} by similarity to the last few they liked.</p>`;
}

export function ordinal(n: number): string {
  const t = n % 100;
  const e = t > 10 && t < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${count(n)}${e}`;
}

export function render(): string {
  const c = counts(readers, START);
  const slots = [0, 1, 2]
    .map((b) => readers.map((_, i) => `<circle cx="${f(slot(i).x + b * 100)}" cy="${f(slot(i).y)}" r="0.9"/>`).join(""))
    .join("");
  const dots = readers
    .map((r, i) => {
      const b = bin(r, START);
      return `<circle class="rw-d${b}${i === FIRST ? " rw-on" : ""}" data-i="${i}" cx="${f(slot(i).x + b * 100)}" cy="${f(slot(i).y)}" r="3.3"/>`;
    })
    .join("");
  const names = ["lost at retrieval", "lost at ranking", "shown"];
  const n = said(c);
  return `<div class="rw-stages">
<div><p class="rw-stage">Retrieval</p><div class="rw-pair">${choice("source", "picks by", SOURCES.map((v) => [v, SAY[v]]), START.source)}${choice("kept", "keeps", KEPT.map((v) => [String(v), count(v)]), String(START.kept))}</div></div>
<div><p class="rw-stage">Ranking</p>${choice("ranker", "ranker", RANKERS.map((v) => [v, RANK[v]]), START.ranker)}</div>
<div><p class="rw-stage">Page</p><p class="rw-ten">ten books</p></div>
</div>
<svg viewBox="0 0 300 ${f(BINS + 10 * PITCH + 1)}" role="img" aria-label="Of 100 readers' next books, ${c[0]} are lost at retrieval, ${c[1]} at ranking and ${c[2]} are shown"><g data-part="stream">${stream(c)}</g><g class="rw-slots">${slots}</g><g data-part="dots">${dots}</g></svg>
<div class="rw-counts" aria-live="polite">${names.map((t, b) => `<p class="rw-t${b}"><output name="n${b}">${n[b]}</output> <span>${t}</span></p>`).join("")}</div>
<div class="rw-story"><div data-part="story">${story(FIRST, START)}</div><button type="button" name="another" disabled>Another reader</button></div>`;
}
