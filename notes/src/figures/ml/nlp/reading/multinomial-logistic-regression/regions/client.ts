// Removing a review, or adding the penalty, trains again from zero, a slice of
// the steps in each frame.

import { define, enable, part } from "#lib/figure.ts";
import { PENALTY, REVIEWS, advance, fresh, hasBest } from "./model.ts";
import { chartHtml, chosen, opening, planeHtml, verdictHtml, type State } from "./render.ts";

define("mlr-regions", (root) => {
  const plane = part(root, "plane");
  const penalty = part<HTMLInputElement>(root, "penalty");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let s: State = opening();
  let frame = 0;

  const draw = () => {
    const at = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>("mlr-regions [data-i]")?.dataset.i;
    plane.innerHTML = planeHtml(s);
    part(root, "chart").innerHTML = chartHtml(s);
    if (at) plane.querySelector<SVGElement>(`[data-i="${at}"]`)?.focus({ preventScroll: true });
  };

  const tick = () => {
    frame = 0;
    const reviews = chosen(s.inside);
    const until = performance.now() + 10;
    // Early steps are what the eye follows, so they get frames of their own.
    let run = s.run;
    do run = advance(run, reviews, s.penalty ? PENALTY : 0, still ? 5000 : Math.max(1, Math.min(1000, Math.ceil(run.steps / 6))));
    while (!run.done && (still || run.steps > 3000) && performance.now() < until);
    s = { ...s, run };
    if (!still || run.done) draw();
    if (!run.done) frame = requestAnimationFrame(tick);
  };

  const change = (inside: boolean[], on: boolean) => {
    cancelAnimationFrame(frame);
    penalty.checked = on;
    const run = fresh();
    s = { inside, penalty: on, best: hasBest(chosen(inside)), run: inside.some(Boolean) ? run : { ...run, done: true } };
    part(root, "verdict").innerHTML = verdictHtml(s);
    draw();
    if (!s.run.done) frame = requestAnimationFrame(tick);
  };

  const toggle = (event: Event) => {
    const dot = (event.target as Element).closest<HTMLElement>("[data-i]");
    if (!dot) return;
    event.preventDefault();
    change(s.inside.map((v, i) => (i === Number(dot.dataset.i) ? !v : v)), s.penalty);
  };
  plane.addEventListener("click", toggle);
  plane.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") toggle(event);
  });
  penalty.addEventListener("change", () => change(s.inside, penalty.checked));
  enable(root);

  return {
    /** "5" removes review 5; "5 penalty" also turns the penalty on; "" puts all back. */
    apply(state) {
      const names = state.split(" ");
      change(REVIEWS.map((_, i) => !names.includes(String(i))), names.includes("penalty"));
    },
  };
});
