// Markup for the two forests, the row of sets to merge, and what each holds.

import { DOTS, height, layout, play, sets, total, type Forest, type Rule, type State } from "./model.ts";

export const OPENING = "ab bc cd de ef fg gh";

const COLUMN = 20;
const LEVEL = 25;
const LEFT = 26;
const TOP = 12;
const RADIUS = 9;
const WIDTH = LEFT + 7 * COLUMN + 14;
const HEIGHT = TOP * 2 + 7 * LEVEL;
const NAMES: Record<Rule, string> = { first: "First under second", smaller: "Smaller under larger" };

const spell = (set: readonly number[]): string => set.map((x) => DOTS[x]).join(" ");
const steps = (n: number): string => `${n} ${n === 1 ? "step" : "steps"}`;

function describe(f: Forest): string {
  const links = [...DOTS].flatMap((c, i) => (f[i] === i ? [] : [`${c} under ${DOTS[f[i]]}`]));
  return links.length ? links.join(", ") : "Eight single vertices";
}

export type Places = { x: number; y: number }[];

/** The drawing inside the svg; `at` may lie between two states while dots move. */
export function forestSvg(f: Forest, moved: readonly number[], at: Places): string {
  const px = ({ x, y }: { x: number; y: number }) => [LEFT + x * COLUMN, TOP + y * LEVEL].map((n) => Math.round(n * 10) / 10);
  const rules = Array.from({ length: 8 }, (_, d) => `<text class="tr-level" x="0" y="${TOP + d * LEVEL + 4.5}">${d}</text><path class="tr-rule" d="M13 ${TOP + d * LEVEL}H${WIDTH}"/>`);
  const links = f.map((p, v) => {
    if (p === v) return "";
    const [[x1, y1], [x2, y2]] = [px(at[v]), px(at[p])];
    return `<path class="tr-link" d="M${x1} ${y1}L${x2} ${y2}"/>`;
  });
  const dots = f.map((p, v) => {
    const [x, y] = px(at[v]);
    const kind = p === v ? "name" : moved.includes(v) ? "moved" : "dot";
    return `<g data-dot="${v}"><circle class="tr-${kind}" cx="${x}" cy="${y}" r="${RADIUS}"/><text class="tr-letter tr-letter-${kind}" x="${x}" y="${y + 4.3}">${DOTS[v]}</text></g>`;
  });
  return [...rules, ...links, ...dots].join("");
}

export function countHtml(f: Forest): string {
  return `<b>${steps(height(f))}</b> at most<br>${steps(total(f))} in all`;
}

export const label = (rule: Rule, f: Forest): string => `${NAMES[rule]}. ${describe(f)}.`;

/** One button for each set; the pressed one goes first in the next merge. */
export function setsHtml(s: State, chosen: number | null, live: boolean): string {
  const all = sets(s);
  return all
    .map((set) => `<button type="button" class="tr-set" data-set="${set[0]}" aria-label="Set ${spell(set)}" aria-pressed="${chosen !== null && set.includes(chosen)}"${live && all.length > 1 ? "" : " disabled"}>${spell(set)}</button>`)
    .join("");
}

export function hintText(s: State, chosen: number | null): string {
  if (sets(s).length === 1) return "All eight are in one set.";
  if (chosen === null) return "Select the first set of a merge.";
  return `First set: ${spell(sets(s).find((set) => set.includes(chosen))!)}. Select the second set.`;
}

function side(rule: Rule, s: State): string {
  const f = s[rule];
  return `<div class="tr-side"><p class="tr-title">${NAMES[rule]}</p><svg data-part="${rule}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${label(rule, f)}">${forestSvg(f, s.moved[rule], layout(f))}</svg><p class="tr-count" data-part="count-${rule}">${countHtml(f)}</p></div>`;
}

export function render(): string {
  const s = play(OPENING);
  return `<div class="tr-row"><div class="tr-sets" data-part="sets">${setsHtml(s, null, false)}</div><button type="button" class="tr-again" data-part="again" disabled>Start over</button></div>
<p class="tr-hint" data-part="hint" aria-live="polite">${hintText(s, null)}</p>
<div class="tr-sides">${side("first", s)}${side("smaller", s)}</div>
<p class="tr-key"><span class="tr-swatch"></span>moved one step farther from its root in the last merge</p>`;
}
