// Browser side: a question and a guess, each answered by the path it was about.

import { define, part } from "#lib/figure.ts";
import { LEADS } from "./render.ts";

define("llm-cures", (root) => {
  const plot = part(root, "plot");
  const guess = part(root, "guess");
  let stage = 0;

  const show = (to: number) => {
    stage = to;
    root.dataset.at = `${stage}`;
    part(root, "lead").innerHTML = LEADS[stage];
    for (const el of root.querySelectorAll<HTMLElement>("[data-stage]")) el.classList.toggle("lc-off", Number(el.dataset.stage) > stage);
  };

  root.addEventListener("click", (event) => {
    if (stage > 1) return;
    const button = (event.target as Element).closest('[data-part="show"]');
    if (button) {
      guess.hidden = true;
      show(stage + 1);
      // The button is replaced by the next one, or gone: keep the keyboard's place.
      const next = root.querySelector<HTMLElement>('[data-part="show"]') ?? part(root, "lead");
      if (stage > 1) next.tabIndex = -1;
      next.focus({ preventScroll: true });
    } else if (stage === 1 && plot.contains(event.target as Node)) {
      const box = plot.getBoundingClientRect();
      guess.style.left = `${((event.clientX - box.left) / box.width) * 100}%`;
      guess.style.top = `${((event.clientY - box.top) / box.height) * 100}%`;
      guess.hidden = false;
      show(stage + 1);
    }
  });
  show(0);
  return {
    /** "order" shows the first cure, "both" the second too. */
    apply(state) {
      guess.hidden = true;
      show(state === "both" ? 2 : 1);
    },
  };
});
