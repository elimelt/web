import { LOOP, companyOf, settle, unhappy, type Pair } from "../market.ts";
import { C, S, pairsText, sidesSvg, type Look } from "../sides.ts";

/** Three unhappy pairs, and no way out. */
export const START = [0, 3, 1, 2];

/** Every pairing seen so far, in the order it was first seen, and which one is showing. */
export interface Walk {
  seen: number[][];
  at: number;
  /** The showing pairing had been seen before this move. */
  again: boolean;
  moved: { pair: Pair; left: Pair } | null;
}

const same = (a: number[], b: number[]) => a.every((x, i) => x === b[i]);

export const walk = (): Walk => ({ seen: [START], at: 0, again: false, moved: null });

export function step(w: Walk, pair: Pair): Walk {
  const m = w.seen[w.at];
  const next = settle(m, pair);
  const at = w.seen.findIndex((x) => same(x, next));
  const moved = { pair, left: [companyOf(m, pair[1]), m[pair[0]]] as Pair };
  return at < 0 ? { seen: [...w.seen, next], at: w.seen.length, again: false, moved } : { seen: w.seen, at, again: true, moved };
}

/** The pairings that follow for ever from m when each leaves one pair to go, or none. */
export function ring(m: number[]): number[][] {
  const out: number[][] = [];
  for (let x = m; ; ) {
    const u = unhappy(LOOP, x);
    if (u.length !== 1) return [];
    out.push(x);
    x = settle(x, u[0]);
    if (same(x, m)) return out;
    if (out.length > 24) return [];
  }
}

export function sides(m: number[]): string {
  const wishes = unhappy(LOOP, m);
  const companies = LOOP.companies.map((l, c): Look => ({ name: C(c), list: l.map(S), boxed: S(m[c]), wanted: wishes.filter((p) => p[0] === c).map((p) => S(p[1])) }));
  const students = LOOP.students.map((l, s): Look => ({ name: S(s), list: l.map(C), boxed: C(companyOf(m, s)), wanted: wishes.filter((p) => p[1] === s).map((p) => C(p[0])) }));
  const lines = [...m.map((s, c) => ({ pair: [c, s] as Pair, kind: "together" as const })), ...wishes.map((pair) => ({ pair, kind: "wish" as const }))];
  const label = `${pairsText(m)}. ${wishes.length ? `Would rather be together: ${wishes.map(([c, s]) => `${C(c)} and ${S(s)}`).join(", ")}` : "Nobody would rather move"}.`;
  return sidesSvg(companies, students, lines, label);
}

export function actions(m: number[], live = true): string {
  const wishes = unhappy(LOOP, m);
  return wishes.map(([c, s]) => `<button type="button" data-pair="${c}${s}"${live ? "" : " disabled"}>${C(c)} and ${S(s)} pair up</button>`).join("");
}

export function status(w: Walk): string {
  if (!w.moved) return w.at ? `Pairing ${w.at + 1}.` : "Three pairs want to move. Let one of them go.";
  const { pair, left } = w.moved;
  const what = `${C(pair[0])} and ${S(pair[1])} pair up, which leaves ${C(left[0])} and ${S(left[1])} to each other.`;
  if (!w.again) return what;
  const n = ring(w.seen[w.at]).length;
  return `${what} <b>This is pairing ${w.at + 1} again.</b>${n ? ` These ${n === 8 ? "eight" : n} follow one another for ever, because each leaves only one pair to go.` : ""}`;
}

/** Small drawings of the pairings seen; each is a way back to it. */
export function strip(w: Walk, live = true): string {
  const loop = w.again ? ring(w.seen[w.at]) : [];
  return w.seen
    .map((m, i) => {
      const lines = m.map((s, c) => `<line stroke="currentColor" stroke-width="1.8" x1="3" y1="${4 + c * 8}" x2="33" y2="${4 + s * 8}"/>`).join("");
      const on = i === w.at;
      const cls = loop.some((x) => same(x, m)) ? ' class="ms-loop"' : "";
      return `<li${cls}><button type="button" data-at="${i}"${on ? ' aria-current="true"' : ""}${live ? "" : " disabled"} aria-label="Pairing ${i + 1}: ${pairsText(m)}"><svg viewBox="0 0 36 32" aria-hidden="true">${lines}</svg>${i + 1}</button></li>`;
    })
    .join("");
}

export function render(): string {
  const w = walk();
  return `<div data-part="sides">${sides(START)}</div>
<p class="sm-key">Under each name is its list, favorite first, with the present partner boxed. A dashed line joins two who would rather have each other.</p>
<div class="sm-actions" data-part="actions">${actions(START, false)}</div>
<p class="sm-status" data-part="status" aria-live="polite">${status(w)}</p>
<p class="sm-key ms-past">Pairings so far. Any of them can be opened again.</p>
<ol class="ms-strip" data-part="strip" aria-label="Pairings so far">${strip(w, false)}</ol>`;
}
