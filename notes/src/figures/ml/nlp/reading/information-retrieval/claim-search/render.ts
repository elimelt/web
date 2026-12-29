// Markup of the editable claim: where the right abstract comes, and the
// abstracts above it, each with a bar made of the words that earned its score.

import { count, esc } from "#lib/format.ts";
import { N, RIGHT, parse, parts, rankOf, scores, title, top, type Hit, type Query } from "../index/model.ts";
import { ordinal } from "../index/words.ts";

export const CLAIM = "Silencing of Bcl2 is important for the maintenance and progression of tumors.";
export const EVIDENCE = "Eliminating BCL-2 yielded rapid loss of leukemic cells and significantly prolonged survival";
const HERE = RIGHT["1088"];
/** One scale for every claim, unless a very long one outgrows it. */
const SCALE = 10.6;
const ROWS = 4;

/** "Bcl2>BCL-2;tumors>leukemia" is the claim with those words swapped. */
export function swap(edits: string): string {
  return edits
    .split(";")
    .filter(Boolean)
    .reduce((text, e) => text.replace(...(e.split(">") as [string, string])), CLAIM);
}

export const quoted = (words: string[]): string => {
  const w = words.map((x) => `<i>${esc(x)}</i>`);
  return w.length < 2 ? w.join("") : `${w.slice(0, -1).join(", ")} or ${w.at(-1)}`;
};

function rowHtml(q: Query, h: Hit, scale: number): string {
  const right = h.doc === HERE;
  const all = parts(q, h.doc);
  const found = all.filter((p) => p.value > 0);
  const missing = all.filter((p) => p.value === 0).map((p) => p.text);
  const times = (tf: number) => (tf > 1 ? `<small>×${tf}</small>` : "");
  const segments = found
    .map((p) => `<span class="cs-part" style="width:${((100 * p.value) / scale).toFixed(2)}%" title="${esc(p.text)}: ${p.value.toFixed(2)}"><i></i><b>${esc(p.text)}${times(p.tf)}</b></span>`)
    .join("");
  const said = found.map((p) => `${esc(p.text)}${times(p.tf)}`).join(", ") || "none of these words";
  const why = right
    ? `<p class="cs-why">“${EVIDENCE}”${missing.length ? `<span>Nothing here for ${quoted(missing)}.</span>` : ""}</p>`
    : "";
  return `<li${right ? ' class="cs-right"' : ""}><span class="cs-rank">${count(h.rank)}</span><div><p class="cs-title">${esc(title(h.doc) ?? "An abstract whose title isn’t in this excerpt")}</p><div class="cs-bar" aria-hidden="true">${segments}</div><p class="cs-said">${said}</p>${why}</div><span class="cs-score">${h.score.toFixed(1)}</span></li>`;
}

export function resultHtml(text: string): { place: string; rows: string; note: string } {
  const q = parse(text);
  const s = scores(q);
  const rank = rankOf(s, HERE);
  const found = s[HERE] > 0;
  let list = top(s, ROWS);
  let gap = false;
  if (!list.some((h) => h.doc === HERE)) {
    list = [...list.slice(0, ROWS - 1), { doc: HERE, score: s[HERE], rank }];
    gap = rank > ROWS;
  }
  const scale = Math.max(SCALE, ...list.map((h) => h.score));
  const rows = list.map((h, i) => (gap && i === list.length - 1 ? '<li class="cs-gap" aria-hidden="true">⋮</li>' : "") + rowHtml(q, h, scale)).join("");
  const place = found
    ? `<b>${ordinal(rank)}</b> of ${count(N)} is the abstract that settles it`
    : `<b>Not found.</b> The abstract that settles it has none of these words`;
  const note = q.unknown.length
    ? `${quoted(q.unknown).replace(" or ", " and ")} ${q.unknown.length > 1 ? "aren’t" : "isn’t"} in the 141 terms this page carries, so the search leaves ${q.unknown.length > 1 ? "them" : "it"} out.`
    : "";
  return { place, rows, note };
}

export function render(): string {
  const r = resultHtml(CLAIM);
  return `<label class="cs-ask"><span>Search 5,183 abstracts for</span><textarea name="claim" rows="1" maxlength="160" spellcheck="false" autocapitalize="off" autocomplete="off" disabled>${esc(CLAIM)}</textarea></label>
<p class="cs-note" data-part="note">${r.note}</p>
<p class="cs-place" data-part="place" aria-live="polite">${r.place}</p>
<ol class="cs-rows" data-part="rows">${r.rows}</ol>`;
}
