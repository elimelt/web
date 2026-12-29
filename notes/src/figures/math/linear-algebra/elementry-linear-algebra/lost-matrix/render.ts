// Markup for the lost matrix: M above, R below, and between them, for each
// column, the recipe that holds in both. Cells sit in one grid, written column
// by column, so that Tab goes down a column.

import { column, compare, KEPT, LOST, parse, read, RECIPES, REDUCED, show, type Q, type Recipe } from "./model.ts";

const name = (c: number): string => `<i>c</i><sub>${c + 1}</sub>`;

export function recipeHtml(r: Recipe): string {
  if (r === "pivot") return "pivot";
  if (r.length === 0) return "0";
  return r
    .map((t, i) => {
      const size = show({ n: t.times.n < 0n ? -t.times.n : t.times.n, d: t.times.d });
      const sign = t.times.n < 0n ? (i ? "− " : "−") : i ? "+ " : "";
      return `<span>${sign}${size === "1" ? "" : size.includes("/") ? `${size}&thinsp;` : size}${name(t.of)}</span>`;
    })
    .join(" ");
}

/** A recipe that needs small type to stay in its column. */
export const long = (r: Recipe): boolean => r !== "pivot" && (r.length > 2 || r.some((t) => t.times.d !== 1n));

/** The lost matrix with one entry changed: "2,2=5" is row 2, column 2. */
export function FILLED(edit = ""): Q[][] {
  const M = LOST.map((row) => row.slice());
  const m = /^(\d),(\d)=(.+)$/.exec(edit);
  if (m) M[Number(m[1]) - 1][Number(m[2]) - 1] = parse(m[3])!;
  return M;
}

const words = ["no", "one", "two", "three"];
const list = (cs: number[]): string => cs.map((c) => c + 1).join(", ").replace(/, (\d)$/, " and $1");
const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
const total = (b: boolean[][] | boolean[]): number => (b as boolean[]).flat().filter(Boolean).length;

export function status(c: ReturnType<typeof compare>): string {
  const n = c.pivots.length;
  const pivots = n ? `${words[n][0].toUpperCase()}${words[n].slice(1)} pivot${n > 1 ? "s" : ""}, in column${n > 1 ? "s" : ""} ${list(c.pivots)}.` : "No pivots.";
  const m = total(c.inM);
  if (!m) return `That is the lost matrix. ${pivots} Now change any entry of <i>M</i>.`;
  const r = total(c.inR);
  const k = total(c.inRecipes);
  return `${pivots} <span class="lm-new">Changed</span>: ${many(m, "entry", "entries")} of <i>M</i>, ${r || "none"} of <i>R</i>, ${k ? many(k, "recipe") : "no recipe"}.`;
}

/** Everything the figure shows for a complete matrix. */
export function solved(M: Q[][]) {
  const c = compare(M);
  return { ...c, status: status(c) };
}

/** What to say about a column typed into the puzzle. */
export function verdict(c: number, typed: Q[]): string {
  const { right, recipe } = read(c, typed);
  if (right) return "";
  const col = `Column ${c + 1}`;
  if (recipe === "pivot") return `${col} as typed is no ${c < 2 ? `multiple of ${name(0)}` : `mix of ${name(0)} and ${name(2)}`}, so in <i>R</i> it would get a leading 1 of its own.`;
  const at = (of: number) => recipe.find((t) => t.of === of)?.times;
  const [a, b] = KEPT.map((of) => (at(of) ? show(at(of)!) : "0"));
  return `${col} as typed is ${recipeHtml(recipe)}. In <i>R</i> it would read (${a}, ${b}, 0), not (${column(REDUCED.R, c).map(show).join(", ")}).`;
}

export const ASK = "Type the three missing columns. For the first, ask how column 2 of <i>R</i> is related to column 1.";

export function render(): string {
  const cols = LOST[0].map((_, c) => {
    const kept = KEPT.includes(c);
    const at = (row: number) => `style="grid-area:${row}/${c + 2}"`;
    const m = column(LOST, c)
      .map((x, r) => `<input type="text" name="m" data-at="${r},${c}" value="${kept ? show(x) : ""}" ${at(r + 2)} aria-label="M, row ${r + 1}, column ${c + 1}" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="7" disabled>`)
      .join("");
    const r = column(REDUCED.R, c)
      .map((x, i) => `<span data-r="${i},${c}" ${at(i + 6)}${kept && i === KEPT.indexOf(c) ? ' class="lm-lead"' : ""}>${show(x)}</span>`)
      .join("");
    return `<i class="lm-stripe${kept ? " lm-pivot" : ""}" data-stripe="${c}" style="grid-area:1/${c + 2}/9/${c + 3}"></i><span class="lm-name" ${at(1)}>${name(c)}</span>${m}<span class="lm-recipe" data-recipe="${c}" ${at(5)}>${kept ? recipeHtml(RECIPES[c]) : "?"}</span>${r}`;
  }).join("");
  const matrix = (tag: string, row: number) => `<i class="lm-tag" style="grid-area:${row}/1/${row + 3}/2">${tag}</i><i class="lm-open" style="grid-area:${row}/2/${row + 3}/3"></i><i class="lm-close" style="grid-area:${row}/6/${row + 3}/7"></i>`;
  return `<div class="lm-grid">${matrix("M", 2)}${matrix("R", 6)}${cols}</div>
<p class="lm-status" data-part="status" aria-live="polite">${ASK}</p>`;
}
