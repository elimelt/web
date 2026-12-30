import { LIE, ask, begin, handIn, matching, permutations, waiting, type Pair } from "../market.ts";
import { C, S, pairsText, sidesSvg, type Look } from "../sides.ts";

export const TRUE = LIE.students[0];
/** The false list that gets S1 its first choice, which the figure opens on. */
export const FALSE = [2, 1, 0];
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

export function options(list: number[], live = true): string {
  return OPTIONS.map((l) => {
    const id = l.join("");
    return `<button type="button" data-list="${id}" aria-pressed="${id === list.join("")}"${live ? "" : " disabled"}>${l.map(C).join(" ")}<span>gets ${C(gets(l))}</span></button>`;
  }).join("");
}

export function status(list: number[]): string {
  const c = gets(list);
  const choice = `S1 gets ${C(c)}, its ${ORDINAL[TRUE.indexOf(c)]} choice`;
  return list.join() === TRUE.join() ? `With its true list ${choice}.` : `With this false list ${choice} by its true list.`;
}

/** The proposals one after another, in the order handIn makes them. */
export function asks(list: number[]): string[] {
  const k = { companies: LIE.companies, students: LIE.students.map((own, s) => (s ? own : list)) };
  const out: string[] = [];
  for (let r = begin(k); waiting(r).length; ) {
    r = ask(k, r, waiting(r)[0]);
    const { company, student, other, loser } = r.last!;
    const then = other === null ? "" : loser === company ? `, who keeps ${C(other)}` : `, who drops <b>${C(other)}</b>`;
    out.push(`${C(company)} proposes to ${S(student)}${then}`);
  }
  return out;
}

export const askItems = (list: number[]): string => asks(list).map((a) => `<li>${a}</li>`).join("");

export function render(): string {
  return `<div data-part="sides">${sides(FALSE)}</div>
<p class="ml-ask">List that S1 hands in (true list: ${TRUE.map(C).join(" ")})</p>
<div class="ml-options" data-part="options">${options(FALSE, false)}</div>
<p class="sm-status" data-part="status" aria-live="polite">${status(FALSE)}</p>
<ol class="ml-asks" data-part="asks" aria-label="The proposals, in order">${askItems(FALSE)}</ol>`;
}
