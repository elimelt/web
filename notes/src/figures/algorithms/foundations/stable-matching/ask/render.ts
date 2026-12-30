import { NINE, ask, begin, finish, nextAsk, waiting, type Pair, type Run } from "../market.ts";
import { C, S, pairsText, sidesSvg, type Look } from "../sides.ts";

/** C1 and C2 have proposed to their first choices, and C3 has just taken S1 from C1. */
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
  const label = `${pairsText(NINE.companies.map((_, c) => partner(c))) || "No pairs yet"}. Refused: ${r.refused.map(([c, s]) => `${C(c)} by ${S(s)}`).join(", ") || "none"}.`;
  return sidesSvg(companies, students, lines, label);
}

export function actions(r: Run, live = true): string {
  const off = live ? "" : " disabled";
  const w = waiting(r);
  if (!w.length) return `<button type="button" data-again${off}>Start again</button>`;
  return w.map((c) => `<button type="button" data-pair="${c}${nextAsk(NINE, r, c)}"${off}>${C(c)} proposes to ${S(nextAsk(NINE, r, c))}</button>`).join("");
}

/** newOrder: a run has ended before, and its proposals came in another order. */
export function status(r: Run, newOrder = false): string {
  const l = r.last;
  if (!l) return "All four companies are unmatched. Select the one that proposes next.";
  const [c, s] = [C(l.company), S(l.student)];
  const what =
    l.other === null
      ? `${c} proposes to ${s}, who holds the offer.`
      : l.loser === l.company
        ? `${c} proposes to ${s}, who prefers ${C(l.other)}. ${c} is refused.`
        : `${c} proposes to ${s}, who prefers it to ${C(l.other)}. ${C(l.other)} is refused.`;
  if (waiting(r).length) return what;
  const count = `${r.asks} proposals and ${r.refused.length} refusals`;
  return `${what} <b>The run ends after ${newOrder ? `the same ${count}, made in another order` : count}.</b>`;
}

export function render(): string {
  const end = finish(NINE);
  return `<div data-part="sides">${sides(end)}</div>
<p class="sm-key">Line and box: offer held. Crossed out: refused. Dotted line: next proposal.</p>
<div class="sm-actions" data-part="actions">${actions(end, false)}</div>
<p class="sm-status" data-part="status" aria-live="polite">${status(end)}</p>`;
}
