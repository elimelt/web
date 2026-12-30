// Browser side: the same requests, shared out among more workers.

import { define, enable, part } from "#lib/figure.ts";
import type { Workers } from "./model.ts";
import { CHOICES, mark, markTop, plot, says } from "./render.ts";

define("worker-backlog", (root) => {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-workers]")];
  const show = (workers: Workers): void => {
    part(root, "plot").innerHTML = plot(workers);
    part(root, "says").textContent = says(workers);
    const m = part(root, "mark");
    m.innerHTML = mark(workers);
    m.style.top = markTop(workers);
    for (const b of buttons) b.setAttribute("aria-pressed", String(Number(b.dataset.workers) === workers));
  };
  enable(root);
  for (const b of buttons) b.addEventListener("click", () => show(Number(b.dataset.workers) as Workers));
  return {
    apply: (state) => {
      const w = CHOICES.find((c) => String(c) === state);
      if (w) show(w);
    },
  };
});
