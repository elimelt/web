// Browser side: the rule and the buttons move the run on. A <Try> says "<rule> <visitors>".

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { LAST, start, type Rule } from "./model.ts";
import { SEED, first, view } from "./render.ts";

define("pb-belief-play", (root) => {
  let seed = SEED;
  let run = first();
  const radios = [...root.querySelectorAll<HTMLInputElement>('[name="rule"]')];
  const paint = eachFrame(() => {
    const v = view(run);
    for (const [i, n] of ["A", "B"].entries()) {
      part(root, `curve${n}`).setAttribute("d", v.curve[i]);
      part(root, `record${n}`).textContent = v.record[i];
      const mark = part(root, `mark${n}`);
      mark.hidden = !v.mark;
      if (v.mark) mark.style.left = `${v.mark[i]}%`;
    }
    root.dataset.rule = run.rule;
    part(root, "said").textContent = v.said;
    part(root, "sums").textContent = v.sums;
    part(root, "path").setAttribute("d", v.path);
    const dot = part(root, "dot");
    dot.style.left = `${v.dotX}%`;
    dot.style.top = `${v.dotY}%`;
    for (const name of ["one", "many", "all"]) part<HTMLButtonElement>(root, name).disabled = run.visitors >= LAST;
  });
  const begin = (rule: Rule, visitors: number) => {
    run = start(rule, seed);
    run.advance(visitors);
    paint();
  };
  const go = (name: string, visitors: number) =>
    part(root, name).addEventListener("click", () => {
      run.advance(visitors);
      paint();
    });
  enable(root);
  go("one", 1);
  go("many", 100);
  go("all", LAST);
  part(root, "again").addEventListener("click", () => {
    seed++;
    // As many new visitors as before: at the end, one press shows another ending.
    begin(run.rule, run.visitors);
  });
  // Another rule meets the same visitors, as many of them as before.
  for (const r of radios) r.addEventListener("change", () => begin(r.value as Rule, run.visitors));
  return {
    apply(state) {
      const [rule, visitors] = state.split(" ");
      seed = SEED;
      for (const r of radios) r.checked = r.value === rule;
      begin(rule as Rule, Number(visitors));
    },
  };
});
