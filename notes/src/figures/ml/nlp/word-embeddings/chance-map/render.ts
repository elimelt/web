// The map: every neighbour of one word as a dot, across by how often chance
// would have brought the two together, up by how often they did meet. Both
// axes are logarithmic and stay the same for every word and setting.

import { count, esc } from "#lib/format.ts";
import { type By, type Entry, type Row, ratio, strongest } from "./model.ts";

/** What the slider can ask for. */
export const MARKS = [1, 2, 5, 10, 20, 50, 100, 200];
const X = [0.0025, 9000];
const Y = [0.7, 12000];
const W = 520;
const H = 340;
const lg = Math.log10;
/** Per cent from the left and from the top. */
export const px = (chance: number): number => (100 * lg(chance / X[0])) / lg(X[1] / X[0]);
export const py = (met: number): number => 100 - (100 * lg(met / Y[0])) / lg(Y[1] / Y[0]);
const f = (x: number): string => String(Math.round(x * 10) / 10);
const sx = (chance: number): string => f((px(chance) * W) / 100);
const sy = (met: number): string => f((py(met) * H) / 100);

export interface State {
  row: number;
  by: By;
  /** Index into MARKS. */
  mark: number;
}
export const START: State = { row: 0, by: "count", mark: 0 };

export const times = (r: number): string => `${r >= 9.95 ? count(Math.round(r)) : r.toFixed(1)}×`;
export const expected = (c: number): string => (c >= 9.95 ? count(Math.round(c)) : c >= 0.995 ? c.toFixed(1) : c >= 0.0995 ? c.toFixed(2) : c.toFixed(3));

/** All dots as three paths: above chance, below it, and under the least count. */
export function dots(entries: Entry[], least: number): string {
  const paths = { more: "", less: "", few: "" };
  const seen = new Set<string>();
  for (const e of entries) {
    const kind = e.met < least ? "few" : e.met > e.chance ? "more" : "less";
    const at = `${f(Math.round((px(e.chance) * W) / 50) / 2)} ${sy(e.met)}`;
    if (seen.has(kind + at)) continue;
    seen.add(kind + at);
    paths[kind] += `M${at}h0`;
  }
  return Object.entries(paths)
    .map(([k, d]) => `<path class="cm-${k}" d="${d}"/>`)
    .join("");
}

/** The edge of the region the ten come from. */
function edge(top: Entry[], by: By, least: number): string {
  if (!top.length) return "";
  if (by === "count") return `M0 ${sy(Math.max(least, top.at(-1)!.met) * 0.93)}H${W}`;
  const r = ratio(top.at(-1)!) * 0.93;
  const floor = least * 0.93;
  const corner = floor / r;
  const start = corner > X[0] ? `M0 ${sy(floor)}L${sx(corner)} ${sy(floor)}` : `M0 ${sy(X[0] * r)}`;
  return `${start}L${sx(Y[1] / r)} 0`;
}

/** The edge's name: over its left end when it is level, before its upper end when it slants. */
function edgeName(top: Entry[], by: By, least: number): string {
  if (!top.length) return "";
  const last = top.at(-1)!;
  return by === "count"
    ? `<span class="cm-ten" style="top:${f(py(0.93 * Math.max(least, last.met)))}%">top ten</span>`
    : `<span class="cm-ten cm-slant" style="left:${f(Math.min(100, px(Y[1] / (0.93 * ratio(last)))))}%">top ten</span>`;
}

/** Names for as many of the ten as fit, each beside its dot. Boxes are per cent of the map at its narrowest, 330 px.
    A side that crosses the line of chance or the level edge is the last resort. */
export function labels(top: Entry[], level = 101): { word: string; x: number; y: number; side: string; box: number[] }[] {
  const out: { word: string; x: number; y: number; side: string; box: number[] }[] = [];
  const pts = top.map((e) => [px(e.chance), py(e.met)]);
  const h = 6.6;
  const chanceAt = (x: number): number => py(X[0] * (X[1] / X[0]) ** (x / 100));
  const crossed = (b: number[]): boolean => (b[1] < level && level < b[3]) || (b[1] < chanceAt(b[0]) && chanceAt(b[2]) < b[3]);
  top.forEach((e, i) => {
    const [x, y] = pts[i];
    const w = 1.5 + e.word.length * 2.35;
    const sides: [string, number[]][] = [
      ["right", [x + 1.4, y - h / 2, x + 1.4 + w, y + h / 2]],
      ["left", [x - 1.4 - w, y - h / 2, x - 1.4, y + h / 2]],
      ["over", [x - w / 2, y - h - 1.6, x + w / 2, y - 1.6]],
      ["under", [x - w / 2, y + 1.6, x + w / 2, y + 1.6 + h]],
    ];
    const free = sides.filter(
      ([, b]) =>
        b[0] >= 0 && b[2] <= 101 && b[1] >= 0 && b[3] <= 100 &&
        out.every(({ box: o }) => b[2] <= o[0] || o[2] <= b[0] || b[3] <= o[1] || o[3] <= b[1]) &&
        pts.every(([a, c], j) => j === i || a < b[0] || a > b[2] || c < b[1] || c > b[3]),
    );
    const best = free.find(([, b]) => !crossed(b)) ?? free[0];
    if (best) out.push({ word: e.word, x, y, side: best[0], box: best[1] });
  });
  return out;
}

export function map(row: Row, s: State): string {
  const least = MARKS[s.mark];
  const top = strongest(row.entries, s.by, least);
  const names = labels(top, py(0.93 * (s.by === "count" && top.length ? Math.max(least, top.at(-1)!.met) : least)))
    .map((l) => `<span class="cm-name cm-${l.side}" style="left:${f(l.x)}%;top:${f(l.y)}%">${esc(l.word)}</span>`)
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="cm-chance" d="M${sx(Y[0])} ${H}L${sx(X[1])} ${sy(X[1])}"/>${dots(row.entries, least)}<path class="cm-edge" d="${edge(top, s.by, least)}"/>${top.map((e) => `<circle class="cm-top" cx="${sx(e.chance)}" cy="${sy(e.met)}" r="3.6"/>`).join("")}</svg>${edgeName(top, s.by, least)}${names}`;
}

export function list(row: Row, s: State): string {
  const top = strongest(row.entries, s.by, MARKS[s.mark]);
  const lines = Array.from({ length: 10 }, (_, i) => {
    const e = top[i];
    return e ? `<tr><th scope="row">${esc(e.word)}</th><td>${count(e.met)}</td><td>${expected(e.chance)}</td><td>${times(ratio(e))}</td></tr>` : `<tr aria-hidden="true"><th>&nbsp;</th><td></td><td></td><td></td></tr>`;
  }).join("");
  return `<table><thead><tr><th scope="col"><i></i>near <b>${esc(row.word)}</b></th><th scope="col">met</th><th scope="col">by chance</th><th scope="col">ratio</th></tr></thead><tbody>${lines}</tbody></table>`;
}

const ticks = (values: number[], side: "x" | "y"): string =>
  values.map((v) => `<span class="cm-${side}" style="${side === "x" ? `left:${f(px(v))}` : `top:${f(py(v))}`}%">${v < 1000 ? v : `${v / 1000}k`}</span>`).join("");

export function render(rows: Row[]): string {
  const s = START;
  const pick = rows
    .map((r, i) => `<label><input type="radio" name="cm-row" value="${i}"${i === s.row ? " checked" : ""} disabled><span>${r.word}</span></label>`)
    .join("");
  const way = (by: By, text: string) => `<label><input type="radio" name="cm-by" value="${by}"${s.by === by ? " checked" : ""} disabled><span>${text}</span></label>`;
  return `<div class="cm-pick" role="radiogroup" aria-label="Word">${pick}</div>
<div class="cm-body"><div class="cm-plot"><p class="cm-title">times they met</p>
<div class="cm-frame"><div class="cm-map" data-part="map" role="img" aria-label="Neighbours of the word: how often each met it, against how often chance would have brought them together. The table lists the ten strongest.">${map(rows[s.row], s)}</div>${ticks([1, 10, 100, 1000], "y")}${ticks([0.01, 0.1, 1, 10, 100, 1000], "x")}<span class="cm-zone cm-above">more often than chance</span><span class="cm-zone cm-below">less often</span><span class="cm-tip" data-part="tip" hidden></span></div>
<p class="cm-title cm-foot">times chance would have them meet</p></div>
<div class="cm-side" data-part="list">${list(rows[s.row], s)}</div>
<div class="cm-way" role="radiogroup" aria-label="Which neighbours count as strongest"><span>Strongest by</span>${way("count", "times met")}${way("pmi", "ratio to chance")}</div>
<label class="cm-least"><span>Leave out words met fewer than <output name="least">${MARKS[s.mark]}</output> times</span><input type="range" name="mark" min="0" max="${MARKS.length - 1}" step="1" value="${s.mark}" aria-valuetext="${MARKS[s.mark]}" disabled></label></div>`;
}
