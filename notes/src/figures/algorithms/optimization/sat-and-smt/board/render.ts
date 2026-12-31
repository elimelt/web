// Markup of the board: one row for each decision level, the conflict and the
// clauses learned so far.

import { INPUTS, NAMES, STATES, holds, lit, type State, type Step } from "./model.ts";

const name = (l: number): string => NAMES[Math.abs(l) - 1];
export const literal = (l: number): string => `${l < 0 ? "¬" : ""}${name(l)}`;
export const clause = (c: readonly number[]): string => c.map(literal).join(" ∨ ");
const shown = (c: readonly number[]): string => (c.length > 1 ? `(${clause(c)})` : clause(c));
const list = (xs: string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** The variables of the violated clause and of every clause that it was resolved with. */
export function involved(s: State): Set<string> {
  if (!s.conflict) return new Set();
  return new Set([s.conflict.violated, ...s.conflict.steps.map((x) => x.why)].flat().map(name));
}

function chip(s: State, x: Step, hot: Set<string>): string {
  const from = x.why?.filter((l) => l !== x.lit).map(name) ?? [];
  const why = !x.why ? "decided" : from.length ? `from ${from.join(" ")}` : "learned";
  const kept = s.conflict?.learned.includes(-x.lit);
  const cls = ["sb-chip", !x.why && "sb-decided", hot.has(name(x.lit)) && "sb-hot", kept && "sb-kept"].filter(Boolean).join(" ");
  return `<li class="${cls}"><b>${name(x.lit)} = ${x.lit > 0 ? 1 : 0}</b><small>${why}</small></li>`;
}

export function levels(s: State): string {
  const hot = involved(s);
  return Array.from({ length: s.level + 1 }, (_, level) => {
    const here = s.trail.filter((x) => x.level === level);
    const undone = s.conflict && level > s.conflict.back ? " sb-undone" : "";
    return `<div class="sb-level${undone}"><span>Level ${level}</span><ul>${here.map((x) => chip(s, x, hot)).join("") || `<li class="sb-none">nothing yet</li>`}</ul></div>`;
  }).join("");
}

export function work(s: State): string {
  if (s.closed) return `<p>A clause is violated at level 0, where nothing was decided. The formula is <strong>unsatisfiable</strong>: the two circuits agree on every input.</p>`;
  if (!s.conflict) {
    const free = INPUTS.filter((n) => holds(s.trail, lit(n)) === null);
    return `<p>No clause is violated. ${list(free.map((n) => `<b>${n}</b>`))} ${free.length > 1 ? "are" : "is"} still open.</p>`;
  }
  const { violated, steps, learned, back } = s.conflict;
  const rows = steps.map((x) => `<tr><td>with ${shown(x.why)}</td><td>${shown(x.left)}</td></tr>`).join("");
  return `<table><tbody><tr><td>violated</td><td>${shown(violated)}</td></tr>${rows}</tbody></table>
<p>Learned: <strong class="sb-clause">${shown(learned)}</strong>. The solver returns to level ${back}.</p>`;
}

export const learnedSoFar = (s: State): string => (s.learned.length ? `Learned so far: ${s.learned.map(shown).join(", ")}` : "No clause learned yet");

const choices = INPUTS.flatMap((n) => [`~${n}`, n]);
export const open = (s: State, word: string): boolean => !s.conflict && !s.closed && holds(s.trail, lit(word)) === null;

export function render(s: State = STATES.first): string {
  const button = (w: string) => `<button type="button" data-decide="${w}" disabled>${w.replace("~", "")} = ${w.startsWith("~") ? 0 : 1}</button>`;
  return `<div class="sb-levels" data-part="levels">${levels(s)}</div>
<div class="sb-work" data-part="work" aria-live="polite">${work(s)}</div>
<p class="sb-learned" data-part="learned">${learnedSoFar(s)}</p>
<div class="sb-buttons"><span class="sb-decide" role="group" aria-label="Decide an input">${choices.map(button).join("")}</span><span class="sb-act"><button type="button" data-part="learn" disabled>Learn and go back</button><button type="button" data-part="reset" disabled>Start over</button></span></div>`;
}
