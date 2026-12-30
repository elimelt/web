// Browser side: four boxes pick one of sixteen recorded plans.

import { define, enable, part } from "#lib/figure.ts";
import { OPENING, type State } from "./model.ts";
import { planHtml } from "./render.ts";

const NAMES = ["currency", "language", "index", "stats"] as const;

define("join-broken-plan", (root) => {
  const boxes = Object.fromEntries(NAMES.map((n) => [n, part<HTMLInputElement>(root, n)])) as Record<(typeof NAMES)[number], HTMLInputElement>;
  const draw = () => {
    const s = Object.fromEntries(NAMES.map((n) => [n, boxes[n].checked])) as unknown as State;
    part(root, "plan").innerHTML = planHtml(s);
  };
  enable(root);
  root.addEventListener("change", draw);
  // A browser may restore old ticks after a reload.
  draw();
  return {
    /** "stats", "index", "index stats", "-language": the opening state with that changed. */
    apply(state) {
      const s: State = { ...OPENING };
      for (const word of state.split(" ")) {
        const name = word.replace("-", "") as keyof State;
        if (name in s) s[name] = !word.startsWith("-");
      }
      for (const n of NAMES) boxes[n].checked = s[n];
      draw();
    },
  };
});
