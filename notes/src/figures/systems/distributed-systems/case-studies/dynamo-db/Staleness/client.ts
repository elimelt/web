import { define, enable, part } from "../../../../../../lib/figure.ts";
import data from "./data.json";
import type { Data, Mode } from "./model.ts";
import { drawing, table } from "./render.ts";

define("stale-reads", (root) => {
  const mode = root.dataset.mode as Mode;
  let R = Number(root.dataset.r);
  let W = Number(root.dataset.w);
  const draw = () => {
    for (const b of root.querySelectorAll<HTMLButtonElement>("[data-set]")) b.setAttribute("aria-pressed", String(Number(b.dataset.value) === (b.dataset.set === "R" ? R : W)));
    part(root, "plot").innerHTML = drawing(data as Data, mode, R, W);
    part(root, "table").innerHTML = table(data as Data, mode, R, W);
  };
  enable(root);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-set]");
    if (!b) return;
    if (b.dataset.set === "R") R = Number(b.dataset.value);
    else W = Number(b.dataset.value);
    draw();
  });
  return {
    /** "W R", for example "2 2". */
    apply(state) {
      [W, R] = state.split(" ").map(Number);
      draw();
    },
  };
});
