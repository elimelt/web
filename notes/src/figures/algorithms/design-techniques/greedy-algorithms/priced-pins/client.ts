// Browser side: the value of a job goes up or down, and both passes run again.

import { define, part } from "#lib/figure.ts";
import { OPENING, TOP, parse } from "./model.ts";
import { dayHtml, sumsHtml } from "./render.ts";

define("greedy-prices", (root) => {
  const day = part(root, "day");
  let jobs = parse(OPENING);
  const draw = () => {
    day.innerHTML = dayHtml(jobs, true);
    part(root, "sums").innerHTML = sumsHtml(jobs);
  };
  root.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button[data-job]");
    if (!button) return;
    const i = Number(button.dataset.job);
    const by = Number(button.dataset.by);
    jobs = jobs.with(i, { ...jobs[i], value: Math.min(TOP, Math.max(0, jobs[i].value + by)) });
    draw();
    // The drawing is new, so the focus goes back to the same button, or its twin at the limit.
    const twins = [...day.querySelectorAll<HTMLButtonElement>(`button[data-job="${i}"]`)];
    (twins.find((b) => b.dataset.by === String(by) && !b.disabled) ?? twins.find((b) => !b.disabled))?.focus({ preventScroll: true });
  });
  draw();
  return {
    apply(state) {
      jobs = parse(state);
      draw();
    },
  };
});
