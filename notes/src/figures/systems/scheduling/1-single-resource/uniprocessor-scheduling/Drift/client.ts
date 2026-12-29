// Browser side: move along the run, or hold another lottery on top of it.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { STEP, TURNS, lottery } from "./model.ts";
import { FIRST, curvesHtml, readHtml } from "./render.ts";

const KEEP = 40;

define("share-drift", (root) => {
  const turns = part<HTMLInputElement>(root, "k");
  let seed = FIRST;
  let runs = [lottery(seed)];
  let drawn = 1;
  let stride = false;

  const read = () => {
    const k = Number(turns.value);
    for (const line of root.querySelectorAll<HTMLElement>("[data-at]")) line.style.left = `${(100 * k) / TURNS}%`;
    part(root, "read").innerHTML = readHtml(runs.at(-1)!, k, stride);
    root.classList.toggle("sd-with", stride);
  };
  const draw = eachFrame(() => {
    if (drawn !== seed) for (const kind of ["share", "turns"] as const) part(root, kind).innerHTML = curvesHtml(kind, runs);
    drawn = seed;
    read();
  });
  const more = (n: number) => {
    for (let i = 0; i < n; i++) runs.push(lottery(++seed));
    runs = runs.slice(-KEEP);
    draw();
  };
  const go = (k: number) => {
    turns.value = String(k);
    draw();
  };
  enable(root);
  turns.addEventListener("input", draw);
  part(root, "again").addEventListener("click", () => more(1));
  for (const plot of root.querySelectorAll<HTMLElement>("[data-plot]")) {
    plot.addEventListener("pointermove", (event) => {
      const box = plot.getBoundingClientRect();
      if (box.width) go(Math.max(STEP, Math.round((((event.clientX - box.left) / box.width) * TURNS) / STEP) * STEP));
    });
  }
  read();
  return {
    /** A number of turns, "many" for twenty more lotteries, or "stride" to lay stride over them. */
    apply(state) {
      if (state === "many") more(20);
      else if (state === "stride") {
        stride = true;
        draw();
      } else {
        runs = [lottery((seed = FIRST))];
        drawn = -1;
        go(Number(state));
      }
    },
  };
});
