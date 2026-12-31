// Browser side: a button decides an input, and after a conflict another one
// adds the learned clause and goes back.

import { define, part } from "#lib/figure.ts";
import { STATES, decide, learn, lit, type State } from "./model.ts";
import { learnedSoFar, levels, open, work } from "./render.ts";

define("sat-board", (root) => {
  let s: State = STATES.first;
  const decisions = [...root.querySelectorAll<HTMLButtonElement>("[data-decide]")];
  const next = part<HTMLButtonElement>(root, "learn");
  const reset = part<HTMLButtonElement>(root, "reset");

  // aria-disabled keeps the focus on a button that has just been used.
  const allow = (b: HTMLButtonElement, on: boolean) => b.setAttribute("aria-disabled", String(!on));
  const show = (to: State) => {
    s = to;
    part(root, "levels").innerHTML = levels(s);
    part(root, "work").innerHTML = work(s);
    part(root, "learned").textContent = learnedSoFar(s);
    for (const b of decisions) allow(b, open(s, b.dataset.decide!));
    allow(next, s.conflict !== null);
    allow(reset, s.trail.length > 0);
  };

  for (const b of decisions) b.addEventListener("click", () => show(decide(s, lit(b.dataset.decide!))));
  next.addEventListener("click", () => show(learn(s)));
  reset.addEventListener("click", () => show(STATES.empty));
  for (const b of [...decisions, next, reset]) b.disabled = false;
  show(s);
  return {
    /** The name of a state: empty, first, second, third, end or other. */
    apply: (state) => show(STATES[state] ?? STATES.first),
  };
});
