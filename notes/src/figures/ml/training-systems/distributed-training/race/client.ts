// Browser side: a clock to drag and a number of workers to change.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { WORKERS, total } from "./model.ts";
import { FIRST, clockText, finishHtml, panelHtml, spoken } from "./render.ts";

define("training-race", (root) => {
  const time = part<HTMLInputElement>(root, "time");
  const less = part<HTMLButtonElement>(root, "less");
  const more = part<HTMLButtonElement>(root, "more");
  let n = FIRST;

  const draw = eachFrame(() => {
    const t = Number(time.value);
    part(root, "clock").textContent = clockText(t);
    time.setAttribute("aria-valuetext", spoken(n, t));
    part(root, "n").textContent = `${n} workers`;
    part(root, "ends").innerHTML = finishHtml(n);
    part(root, "ps").innerHTML = panelHtml("ps", n, t);
    part(root, "ring").innerHTML = panelHtml("ring", n, t);
    // aria-disabled keeps the focus on a button that has reached its end.
    less.setAttribute("aria-disabled", String(n === WORKERS[0]));
    more.setAttribute("aria-disabled", String(n === WORKERS.at(-1)));
  });
  const set = (to: number) => {
    if (!WORKERS.includes(to)) return;
    n = to;
    draw();
  };

  enable(root);
  draw();
  time.addEventListener("input", draw);
  less.addEventListener("click", () => set(n - 1));
  more.addEventListener("click", () => set(n + 1));
  return {
    /** "6 end": six workers when the server is done; "6 ring": when the ring is. */
    apply(state) {
      const [count, when] = state.split(" ");
      set(Number(count));
      time.value = String(total(when === "ring" ? "ring" : "ps", n) * (when === "half" ? 0.5 : 1));
      draw();
    },
  };
});
