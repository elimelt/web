// Two teams, one cluster, and the number the rule compares.

import { angle, againstHalf, COUNT, demand, divide, type Rule, type Vec } from "./model.ts";
import { bars, frame, handle, HEIGHT, LEFT, levelLine, names, pct, point, ray, rect, SIZE, TEAMS, TOP, WIDTH } from "./draw.ts";

export type Counted = Exclude<Rule, "market">;
export interface State {
  rule: Counted;
  /** Angles of the two demands, 0 for all CPUs and 90 for all memory. */
  turn: [number, number];
}

export const RULES: { id: Counted; label: string; says: string }[] = [
  { id: "cpu", label: "CPUs only", says: "Kept equal: the share of the CPUs." },
  { id: "sum", label: "sum of shares", says: "Kept equal: the CPU share plus the memory share." },
  { id: "largest", label: "dominant share", says: "Kept equal: the larger of the two shares (DRF)." },
];

export const OPENING: State = { rule: "largest", turn: [angle([3, 1]), angle([1, 3])] };

export const divided = (s: State): [Vec, Vec] => divide(s.rule, demand(s.turn[0]), demand(s.turn[1]));

export function scene(s: State): string {
  const held = divided(s);
  const half = SIZE / 2;
  const parts = [0, 1].map((u) => {
    const worse = againstHalf(held[u]) < 0.995;
    return ray(u, demand(s.turn[u]), "dq-ray", held[u]) + rect(u, held[u], worse ? "dq-held dq-worse" : "dq-held") + levelLine(u, s.rule, held[u]);
  });
  const [mx, my] = point(0, [0.5, 0.5]);
  return `${frame}<rect class="dq-half" x="${LEFT}" y="${my}" width="${half}" height="${half}"/><rect class="dq-half" x="${mx}" y="${TOP}" width="${half}" height="${half}"/>${parts.join("")}${names}${bars(held)}`;
}

export function readout(s: State): string {
  const held = divided(s);
  const rows = held.map((h, u) => {
    const times = againstHalf(h);
    const worse = times < 0.995;
    const half = `${u ? "its" : "their"} own half`;
    const verdict = Math.abs(times - 1) < 0.005 ? `as much work as in ${half}` : `${worse ? "only " : ""}${times.toFixed(2)} times the work of ${half}`;
    return `<li><b class="dq-t${u}">${TEAMS[u]}</b> at ${pct(COUNT[s.rule](h))}<span class="${worse ? "dq-bad" : ""}">${verdict}</span></li>`;
  });
  return `<p>${RULES.find((r) => r.id === s.rule)!.says}</p><ul>${rows.join("")}</ul>`;
}

export function render(): string {
  const s = OPENING;
  const held = divided(s);
  const buttons = RULES.map((r) => `<button type="button" name="rule" value="${r.id}" aria-pressed="${r.id === s.rule}" disabled>${r.label}</button>`).join("");
  return `<div class="dq-side"><div class="dq-rules" role="group" aria-label="The number that the scheduler keeps equal"><span>Keep equal</span> ${buttons}</div><div class="dq-readout" data-part="readout" aria-live="polite">${readout(s)}</div>
<p class="dq-key"><i></i> half of every machine</p></div>
<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" data-part="svg" role="group" aria-label="The cluster as a square: its width is all CPUs and its height all memory. Builds hold a rectangle at the lower left, search one at the upper right."><g data-part="scene">${scene(s)}</g>${[0, 1].map((u) => handle(u, held[u], `what ${TEAMS[u]} ${u ? "needs" : "need"}`, s.turn[u], `h${u}`)).join("")}</svg>`;
}
