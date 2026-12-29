import { NINE, ask, begin, nextAsk, waiting, type Pair, type Run } from "../market.ts";
import { C, S, pairsText, sidesSvg, type Look } from "../sides.ts";

/** C1 and C2 have asked their favorites, and C3 has just taken S1 from C1. */
export const AFTER_THREE: Run = [0, 1, 2].reduce((r, c) => ask(NINE, r, c), begin(NINE));

export function sides(r: Run): string {
  const refusedBy = (s: number) => r.refused.filter((p) => p[1] === s).map((p) => C(p[0]));
  const refusals = (c: number) => r.refused.filter((p) => p[0] === c).map((p) => S(p[1]));
  const partner = (c: number) => r.holds.indexOf(c);
  const companies = NINE.companies.map((l, c): Look => ({ name: C(c), list: l.map(S), boxed: partner(c) < 0 ? null : S(partner(c)), crossed: refusals(c) }));
  const students = NINE.students.map((l, s): Look => ({ name: S(s), list: l.map(C), boxed: r.holds[s] === null ? null : C(r.holds[s]), crossed: refusedBy(s) }));
  const lines = [
    ...waiting(r).map((c) => ({ pair: [c, nextAsk(NINE, r, c)] as Pair, kind: "next" as const })),
    ...r.holds.flatMap((c, s) => (c === null ? [] : [{ pair: [c, s] as Pair, kind: "together" as const }])),
  ];
  const label = `${pairsText(NINE.companies.map((_, c) => partner(c))) || "Nobody is paired"}. Refused: ${r.refused.map(([c, s]) => `${C(c)} by ${S(s)}`).join(", ") || "nobody"}.`;
  return sidesSvg(companies, students, lines, label);
}

export function actions(r: Run, live = true): string {
  const off = live ? "" : " disabled";
  const w = waiting(r);
  if (!w.length) return `<button type="button" data-again>Start again</button>`;
  return w.map((c) => `<button type="button" data-pair="${c}${nextAsk(NINE, r, c)}"${off}>${C(c)} asks ${S(nextAsk(NINE, r, c))}</button>`).join("");
}

/** newOrder: a run has ended before, and its asks came in another order. */
export function status(r: Run, newOrder = false): string {
  const l = r.last;
  if (!l) return "All four companies are waiting. Let one of them ask.";
  const [c, s] = [C(l.company), S(l.student)];
  const what =
    l.other === null
      ? `${c} asks ${s}, who holds the offer.`
      : l.loser === l.company
        ? `${c} asks ${s}, who likes ${C(l.other)} better. ${c} is refused.`
        : `${c} asks ${s}, who likes it better than ${C(l.other)}. ${C(l.other)} is refused.`;
  if (waiting(r).length) return what;
  const count = `${r.asks} asks and ${r.refused.length} refusals`;
  return `${what} <b>Nobody is waiting, after ${newOrder ? `the same ${count} in another order` : count}.</b>`;
}

export function render(): string {
  return `<div data-part="sides">${sides(AFTER_THREE)}</div>
<p class="sm-key">A line and a box: held for now. Crossed out: refused. Dotted: the next to be asked.</p>
<div class="sm-actions" data-part="actions">${actions(AFTER_THREE, false)}</div>
<p class="sm-status" data-part="status" aria-live="polite">${status(AFTER_THREE)}</p>`;
}
