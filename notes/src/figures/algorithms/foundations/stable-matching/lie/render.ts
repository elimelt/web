import { LIE, handIn, matching, permutations, type Pair } from "../market.ts";
import { C, S, pairsText, sidesSvg, type Look } from "../sides.ts";

export const TRUE = LIE.students[0];
const ORDINAL = ["first", "second", "last"];
const OPTIONS = [TRUE, ...permutations(3).filter((l) => l.join() !== TRUE.join()).sort((a, b) => (a.join() < b.join() ? -1 : 1))];

export const gets = (list: number[]): number => handIn(LIE, 0, list).holds[0]!;

export function sides(list: number[]): string {
  const r = handIn(LIE, 0, list);
  const m = matching(r);
  const companies = LIE.companies.map((l, c): Look => ({ name: C(c), list: l.map(S), boxed: S(m[c]), crossed: r.refused.filter((p) => p[0] === c).map((p) => S(p[1])) }));
  const students = LIE.students.map((l, s): Look => ({ name: S(s), list: (s ? l : list).map(C), boxed: C(m.indexOf(s)), crossed: r.refused.filter((p) => p[1] === s).map((p) => C(p[0])) }));
  return sidesSvg(companies, students, m.map((s, c) => ({ pair: [c, s] as Pair, kind: "together" as const })), `S1 hands in ${list.map(C).join(", ")}. ${pairsText(m)}.`);
}

export function options(list: number[], tried: string[], live = true): string {
  return OPTIONS.map((l) => {
    const id = l.join("");
    const result = tried.includes(id) ? `<span>gets ${C(gets(l))}</span>` : `<span class="ml-open">?</span>`;
    return `<button type="button" data-list="${id}" aria-pressed="${id === list.join("")}"${live ? "" : " disabled"}>${l.map(C).join(" ")}${result}</button>`;
  }).join("");
}

export function status(list: number[]): string {
  const c = gets(list);
  const truth = list.join() === TRUE.join();
  return `${truth ? "With its true list" : "With this list"} S1 gets ${C(c)}, really its ${ORDINAL[TRUE.indexOf(c)]} choice.`.replace(truth ? "really " : "\0", "");
}

export function render(): string {
  return `<div data-part="sides">${sides(TRUE)}</div>
<p class="ml-ask">S1 hands in</p>
<div class="ml-options" data-part="options">${options(TRUE, [TRUE.join("")], false)}</div>
<p class="sm-status" data-part="status" aria-live="polite">${status(TRUE)}</p>`;
}
