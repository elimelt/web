// Browser side: the curve waits for a guess, from a button or a ring.

import { define } from "#lib/figure.ts";

define("rr-quota", (root) => {
  root.classList.add("rq-asking");
  const answer = (g: string) => {
    root.classList.remove("rq-asking");
    root.querySelector(`[data-g="${g}"]`)?.classList.add("rq-mine");
    const ask = root.querySelector<HTMLElement>(".rq-ask")!;
    ask.textContent = `Ten places already give ${ask.dataset.ten}. You said ${g}.`;
  };
  root.addEventListener("click", (e) => {
    const t = e.target as Element;
    const g = t.closest("button")?.value ?? t.closest("[data-g]")?.getAttribute("data-g");
    if (g) answer(g);
  });
  return { apply: () => root.classList.remove("rq-asking") };
});
