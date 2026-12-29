// Browser side: + and − double and halve a factor, and every division tried
// stays on a short list.

import { count } from "#lib/format.ts";
import { define, part } from "#lib/figure.ts";
import { START, allowed, divide, type Division, type Factor, type Factors } from "./division.ts";
import { canGo, countHtml, memoryHtml, stepHtml, triesHtml } from "./render.ts";

const KEEP = 6;

define("divide-cluster", (root) => {
  let now: Division = divide(START);
  let tries: Division[] = [];
  const same = (a: Factors, b: Factors) => a.t === b.t && a.c === b.c && a.p === b.p;

  const draw = () => {
    for (const k of ["t", "c", "p"] as const) part(root, k).textContent = String(now[k]);
    part(root, "copies").textContent = count(now.copies);
    part(root, "count").innerHTML = countHtml(now);
    part(root, "memory").innerHTML = memoryHtml(now);
    part(root, "step").innerHTML = stepHtml(now);
    for (const b of root.querySelectorAll<HTMLButtonElement>("[data-step]")) {
      const [k, way] = b.dataset.step!;
      // aria-disabled keeps the focus on a button that has reached its end.
      b.disabled = false;
      b.setAttribute("aria-disabled", String(!canGo(now, k as Factor, way === "+")));
    }
    part(root, "shelf").hidden = !tries.length;
    part(root, "tries").innerHTML = triesHtml(tries, true);
  };

  const go = (next: Factors) => {
    if (!allowed(next) || same(next, now)) return;
    tries = [now, ...tries.filter((x) => !same(x, now) && !same(x, next))].slice(0, KEEP);
    now = divide(next);
    draw();
  };

  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset.step) {
      const [k, way] = b.dataset.step as unknown as [Factor, string];
      if (canGo(now, k, way === "+")) go({ t: now.t, c: now.c, p: now.p, [k]: way === "+" ? now[k] * 2 : now[k] / 2 });
    } else if (b.dataset.try) {
      const [t, c, p] = b.dataset.try.split(",").map(Number);
      go({ t, c, p });
    }
  });
  draw();
  return {
    /** "8 16 16": GPUs per layer, per sequence, per stack of layers. */
    apply(state) {
      const [t, c, p] = state.split(" ").map(Number);
      go({ t, c, p });
    },
  };
});
