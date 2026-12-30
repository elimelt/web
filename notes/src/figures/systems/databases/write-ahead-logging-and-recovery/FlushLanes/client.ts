import { define, enable, part } from "../../../../../lib/figure.ts";
import { lanesHtml, scoreHtml } from "./render.ts";

define("flush-lanes", (root) => {
  const show = (n: number) => {
    for (const b of root.querySelectorAll<HTMLElement>("[data-n]")) b.setAttribute("aria-pressed", String(Number(b.dataset.n) === n));
    part(root, "lanes").innerHTML = lanesHtml(n);
    part(root, "score").innerHTML = scoreHtml(n);
  };
  enable(root);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-n]");
    if (b) show(Number(b.dataset.n));
  });
  return { apply: (state) => show(Number(state)) };
});
