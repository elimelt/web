// Every change in a box becomes steps at that phone; both copies are merged again.
import { define, enable, part } from "../../../../../../lib/figure.ts";
import { BASE, PHONES, SCENES, alone, typedBetween, type Phone, type Rule, type Step } from "./model.ts";
import { outcome } from "./render.ts";

const fresh = <T>(x: T): T => JSON.parse(JSON.stringify(x));

define("two-phones", (root) => {
  const rule = root.dataset.rule as Rule;
  let steps: Record<Phone, Step[]> = fresh(SCENES[root.dataset.scene!]);
  const box = (p: Phone) => part<HTMLInputElement>(root, p);

  const draw = () => {
    const o = outcome(rule, steps);
    for (const p of PHONES) part(root, `copy${p}`).innerHTML = o.copies[p];
    const verdict = part(root, "verdict");
    if (verdict.textContent !== o.verdict) verdict.textContent = o.verdict;
    verdict.classList.toggle("tp-differ", !o.same);
  };
  const fill = () => {
    for (const p of PHONES) box(p).value = alone(BASE, steps[p]);
    draw();
  };
  enable(root);
  fill();
  for (const p of PHONES) {
    box(p).addEventListener("input", () => {
      steps[p].push(...typedBetween(alone(BASE, steps[p]), box(p).value));
      draw();
    });
  }
  return {
    apply(scene) {
      steps = fresh(SCENES[scene]);
      fill();
    },
  };
});
