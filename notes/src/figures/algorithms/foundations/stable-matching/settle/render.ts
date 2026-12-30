import { LOOP, companyOf, settle, unhappy, type Pair } from "../market.ts";
import { C, S, pairsText, sidesSvg, type Look } from "../sides.ts";

/** Three blocking pairs, and no order of moves that ends. */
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

/** The cycle through m of pairings that have one blocking pair each, or none. */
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

/** From START into the cycle and once around it, back to a pairing seen before. */
export function cycle(): Walk {
  let w = step(walk(), unhappy(LOOP, START)[0]);
  while (!w.again) w = step(w, unhappy(LOOP, w.seen[w.at])[0]);
  return w;
}

export function sides(m: number[]): string {
  const wishes = unhappy(LOOP, m);
  const companies = LOOP.companies.map((l, c): Look => ({ name: C(c), list: l.map(S), boxed: S(m[c]), wanted: wishes.filter((p) => p[0] === c).map((p) => S(p[1])) }));
  const students = LOOP.students.map((l, s): Look => ({ name: S(s), list: l.map(C), boxed: C(companyOf(m, s)), wanted: wishes.filter((p) => p[1] === s).map((p) => C(p[0])) }));
  const lines = [...m.map((s, c) => ({ pair: [c, s] as Pair, kind: "together" as const })), ...wishes.map((pair) => ({ pair, kind: "wish" as const }))];
  const label = `${pairsText(m)}. ${wishes.length ? `Blocking pairs: ${wishes.map(([c, s]) => `${C(c)} and ${S(s)}`).join(", ")}` : "No blocking pairs"}.`;
  return sidesSvg(companies, students, lines, label);
}

export function actions(m: number[], live = true): string {
  const wishes = unhappy(LOOP, m);
  return wishes.map(([c, s]) => `<button type="button" data-pair="${c}${s}"${live ? "" : " disabled"}>${C(c)} and ${S(s)} pair up</button>`).join("");
}

export function status(w: Walk): string {
  if (!w.moved) {
    const n = unhappy(LOOP, w.seen[w.at]).length;
    return `Pairing ${w.at + 1} has ${n === 1 ? "one blocking pair" : `${n} blocking pairs. Select one`}.`;
  }
  const { pair, left } = w.moved;
  const what = `${C(pair[0])} and ${S(pair[1])} pair up, and so do their former partners, ${C(left[0])} and ${S(left[1])}.`;
  if (!w.again) return what;
  const n = ring(w.seen[w.at]).length;
  return `${what} <b>This is pairing ${w.at + 1} again.</b>${n ? ` The ${n === 8 ? "eight" : n} shaded pairings form a cycle that no step leaves, because each has only one blocking pair.` : ""}`;
}

/** Small drawings of the pairings seen; selecting one returns to it. */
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
  const w = cycle();
  const m = w.seen[w.at];
  return `<div data-part="sides">${sides(m)}</div>
<p class="sm-key">Under each name is its list, first choice first, with the current partner boxed. A dashed line joins a blocking pair.</p>
<div class="sm-actions" data-part="actions">${actions(m, false)}</div>
<p class="sm-status" data-part="status" aria-live="polite">${status(w)}</p>
<p class="sm-key ms-past">Pairings reached, in order. Select one to return to it.</p>
<ol class="ms-strip" data-part="strip" aria-label="Pairings reached">${strip(w, false)}</ol>`;
}
