// Browser side: every change to the rule runs the pipeline again.

import { define, part } from "#lib/figure.ts";
import { rowsHtml, runFor, scoreHtml } from "./render.ts";

define("free-gpu", (root) => {
  const jobs = [0, 1, 2].map((i) => part<HTMLSelectElement>(root, `job${i}`));
  const limit = part<HTMLSelectElement>(root, "limit");
  let order = jobs.map((s) => s.value);

  const show = (state: string) => {
    const run = runFor(state);
    const byHand = state === "ZB-H1";
    part(root, "rows").innerHTML = rowsHtml(run);
    part(root, "score").innerHTML = scoreHtml(run);
    part(root, "name").textContent = byHand ? "ZB-H1, planned in advance" : "Split backward pass";
    part(root, "rule").classList.toggle("fg-unused", byHand);
  };
  const byRule = () => {
    jobs.forEach((s, i) => (s.value = order[i]));
    show(`${order.join("")} ${limit.value}`);
  };
  jobs.forEach((s, i) => {
    s.disabled = false;
    s.addEventListener("change", () => {
      // The job this one replaces takes its old place.
      const other = order.indexOf(s.value);
      order[other] = order[i];
      order[i] = s.value;
      byRule();
    });
  });
  limit.disabled = false;
  limit.addEventListener("change", byRule);
  return {
    apply(state) {
      if (state === "ZB-H1") return show(state);
      const [o, n] = state.split(" ");
      order = [...o];
      limit.value = n;
      byRule();
    },
  };
});
