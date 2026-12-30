// Markup for the two lists: ten neighbours, each with a strip that has one
// place for every note of the site, marked where that note lists it too.

import { esc } from "#lib/format.ts";
import { FOLDERS, IDS, N, START, TITLES, rows, type Row, type Score, type Vectors } from "./model.ts";

const pc = (x: number): string => ((x / N) * 100).toFixed(2);

const nth = (n: number): string => {
  const t = n % 100;
  return `${n}${t > 10 && t < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
};

/** One tick for each note that lists this one, joined where they touch. */
function strip(row: Row): string {
  const d = row.listedBy.map((i) => `M${i} 0h1v10h-1z`).join("");
  const walls = FOLDERS.slice(1).map((f) => `M${f.from} 0v10`).join("");
  return `<svg viewBox="0 0 ${N} 10" preserveAspectRatio="none" aria-hidden="true"><path class="tl-wall" d="${walls}"/><path class="tl-tick" d="${d}"/></svg>`;
}

export function rowHtml(row: Row, place: number, live: boolean): string {
  const count = row.listedBy.length;
  const title = esc(TITLES[row.note]);
  return `<li data-note="${row.note}"><span class="tl-place">${place + 1}</span><button type="button" class="tl-title"${live ? "" : " disabled"}>${title}</button>${row.linked ? '<span class="tl-linked">linked</span>' : ""}<span class="tl-strip">${strip(row)}</span><span class="tl-count">in ${count} ${count === 1 ? "list" : "lists"}</span><span class="tl-back">${nth(row.back)}</span></li>`;
}

export const listHtml = (note: number, vectors: Vectors, score: Score, live: boolean): string =>
  rows(note, vectors, score)
    .map((r, i) => rowHtml(r, i, live))
    .join("");

/** The larger folders' names; the narrow hardware's stands a line higher,
 * and on a phone the one before it a line above that. */
const axis = (): string => FOLDERS.filter((f) => f.size > 20).map((f) => `<span${f.name === "hardware" ? ' class="tl-high"' : ""} style="left:${pc(f.from)}%">${f.name}</span>`).join("");

const options = (): string =>
  FOLDERS.map(
    (f) =>
      `<optgroup label="${f.name}">${IDS.slice(f.from, f.from + f.size)
        .map((_, k) => `<option value="${f.from + k}"${f.from + k === START ? " selected" : ""}>${esc(TITLES[f.from + k])}</option>`)
        .join("")}</optgroup>`,
  ).join("");

const choice = (name: string, legend: string, values: [string, string][]): string =>
  `<fieldset class="tl-choice"><legend>${legend}</legend>${values
    .map(([v, words], i) => `<label><input type="radio" name="${name}" value="${v}"${i ? "" : " checked"} disabled><span>${words}</span></label>`)
    .join("")}</fieldset>`;

export function render(): string {
  return `<label class="tl-pick"><span>Closest to</span><select name="note" disabled>${options()}</select></label>
<div class="tl-choices">${choice("score", "ranked by", [["cosine", "cosine"], ["csls", "CSLS"]])}${choice("vectors", "vectors from", [["hashed", "letters"], ["words", "words, by rarity"], ["encoder", "a trained encoder"]])}</div>
<div class="tl-head" aria-hidden="true"><span class="tl-axis">${axis()}</span><span class="tl-backhead">rank of<br>chosen note</span></div>
<ol class="tl-list" data-part="list">${listHtml(START, "hashed", "cosine", false)}</ol>
<p class="tl-key"><i></i> a note that also has this one among its ten closest. Each of the site’s ${N} notes has a place in the strip. <span class="tl-name" data-part="name" aria-live="off"></span></p>
<p class="tl-key"><b>linked</b>: the two notes already have a link. The last column is the rank of the chosen note when all others are ordered by closeness to this one.</p>`;
}
