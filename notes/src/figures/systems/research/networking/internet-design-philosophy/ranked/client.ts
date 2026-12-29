// Browser side: a press puts a goal first, and the decisions are settled again.

import { define, enable, part } from "#lib/figure.ts";
import { GOALS, toTop, type Goal } from "./model.ts";
import { decisionsHtml, goalHtml, tally } from "./render.ts";

define("ranked-goals", (root) => {
  const list = part(root, "goals");
  let order: Goal[] = [...GOALS];

  const set = (next: Goal[]) => {
    order = next;
    order.forEach((g, i) => {
      const li = list.querySelector<HTMLElement>(`[data-goal="${g}"]`)!;
      li.querySelector("button")!.innerHTML = goalHtml(g, i);
      if (list.children[i] !== li) list.insertBefore(li, list.children[i]);
    });
    part(root, "decisions").innerHTML = decisionsHtml(order);
    part(root, "tally").textContent = tally(order);
  };

  enable(root);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    if (b.name === "clark") set([...GOALS]);
    else if (b.name === "reverse") set([...GOALS].reverse());
    else set(toTop(order, b.value as Goal));
    b.focus();
  });
  return {
    /** "clark", "reverse", or a goal to put first in Clark's order. */
    apply(state) {
      set(state === "clark" ? [...GOALS] : state === "reverse" ? [...GOALS].reverse() : toTop(GOALS, state as Goal));
    },
  };
});
