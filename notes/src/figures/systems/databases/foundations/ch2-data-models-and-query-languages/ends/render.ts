// Markup: the tree of places as five strips, each place as wide as the cities
// in it, and under it one row of ticks for where people were born and one for
// where they live. What the chosen plan reads is blue, the people it finds green.

import { count } from "#lib/format.ts";
import { BORN, CITIES, CROWDS, LEVELS, PLANS, crowd, walk, width, type Born, type Person, type Plan } from "./model.ts";

export const START: { plan: Plan; step: number; from: Born } = { plan: "both", step: 3, from: "us" };
const ROW = 20;

const rects = (cells: Iterable<number>, w: number, gap: number): string => {
  let d = "";
  for (const i of cells) d += `M${i * w} 0h${(w - gap).toFixed(2)}v1h-${(w - gap).toFixed(2)}z`;
  return d;
};

function strip(level: number, read: Set<number>): string {
  const w = width(level);
  const n = CITIES / w;
  const gap = w > 1 ? Math.min(2, w * 0.2) : 0;
  const at = (cls: string, d: string) => `<path class="${cls}" transform="translate(0 ${level * ROW}) scale(1 ${ROW - 2})" d="${d}"/>`;
  return at("en-place", rects(Array.from({ length: n }, (_, i) => i).filter((i) => !read.has(i)), w, gap)) + at("en-read", rects(read, w, gap));
}

function ticks(row: number, cities: number[], read: Set<number>, answer: Set<number>): string {
  const y = LEVELS * ROW + 12 + row * 34;
  const kinds: [string, (i: number) => boolean][] = [
    ["en-far", (i) => !read.has(i)],
    ["en-near", (i) => read.has(i) && !answer.has(i)],
    ["en-hit", (i) => answer.has(i)],
  ];
  return kinds
    .map(([cls, is]) => {
      const xs = [...new Set(cities.filter((_, i) => is(i)))];
      return xs.length ? `<path class="${cls}" d="${xs.map((c) => `M${c + 0.5} ${y}v14`).join("")}"/>` : "";
    })
    .join("");
}

export function treeHtml(plan: Plan, people: Person[], from: Born): string {
  const w = walk(plan, people, from);
  const answer = new Set(w.answer);
  const strips = w.places.map((read, level) => strip(level, read)).join("");
  // Names stand on the places, over the drawing, because its width is stretched.
  const name = (text: string, level: number, index: number, asked: boolean) => {
    const wide = (100 * width(level)) / CITIES;
    return `<span class="en-name${w.places[level].has(index) ? " en-on" : ""}${asked ? " en-asked" : ""}" style="left:${index * wide}%;width:${wide}%;top:${level * ROW}px">${text}</span>`;
  };
  const names = name("N. America", 0, 0, from === "na") + name("Europe", 0, 1, true) + name("US", 1, 0, from === "us");
  return `<svg viewBox="0 0 ${CITIES} 172" preserveAspectRatio="none" role="img" aria-label="${w.rows} rows visited, ${answer.size} people found">${strips}${ticks(0, people.map((p) => p[0]), w.born, answer)}${ticks(1, people.map((p) => p[1]), w.lives, answer)}</svg>${names}`;
}

export function plansHtml(plan: Plan, people: Person[], from: Born, live: boolean): string {
  const rows = PLANS.map((p) => walk(p.id, people, from).rows);
  const least = Math.min(...rows);
  return PLANS.map(
    (p, i) => `<label class="en-plan"><input type="radio" name="plan" value="${p.id}"${p.id === plan ? " checked" : ""}${live ? "" : " disabled"}><span>${p.label(BORN[from].name)}</span><b>${count(rows[i])}<small>${rows[i] === least ? "fewest" : "rows"}</small></b></label>`,
  ).join("");
}

export const peopleLabel = (n: number): string => `${count(n)} ${n === 1 ? "person" : "people"}`;

export function render(): string {
  const { plan, step, from } = START;
  const people = crowd(CROWDS[step]);
  const places = (Object.keys(BORN) as Born[]).map((b) => `<label><input type="radio" name="from" value="${b}"${b === from ? " checked" : ""} disabled><span>${BORN[b].name}</span></label>`).join("");
  return `<fieldset class="en-from"><legend>Who lives in Europe and was born in</legend>${places}</fieldset>
<div class="en-tree"><div data-part="tree">${treeHtml(plan, people, from)}</div><span class="en-row en-born">where they were born</span><span class="en-row en-lives">where they live</span></div>
<p class="en-key"><span class="en-k-read">read</span><span class="en-k-hit">read, and in the answer</span></p>
<label class="en-people"><span data-part="count">${peopleLabel(people.length)}</span><input type="range" name="people" min="0" max="${CROWDS.length - 1}" value="${step}" aria-valuetext="${peopleLabel(people.length)}" disabled></label>
<fieldset data-part="plans"><legend class="en-sr">Where the search starts</legend>${plansHtml(plan, people, from, false)}</fieldset>`;
}
