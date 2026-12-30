import { define, enable, part } from "#lib/figure.ts";
import { clamp } from "./model.ts";
import { dotsHtml, rowsHtml, verdict } from "./render.ts";

define("prompting-luck", (root) => {
  const now = { fixed: 12, broke: 7 };
  const draw = () => {
    part(root, "rows").innerHTML = rowsHtml(now.fixed, now.broke);
    part(root, "dots").innerHTML = dotsHtml(now.fixed, now.broke);
    part(root, "verdict").innerHTML = verdict(now.fixed, now.broke);
    part(root, "fixed").textContent = `${now.fixed}`;
    part(root, "broke").textContent = `${now.broke}`;
  };
  enable(root);
  root.addEventListener("click", (event) => {
    const step = (event.target as Element).closest<HTMLElement>("[data-step]")?.dataset.step;
    if (!step) return;
    const [name, by] = step.split(" ") as ["fixed" | "broke", string];
    now[name] = clamp(now[name] + Number(by));
    draw();
  });
  return {
    /** "fixed broken", for example "5 0". */
    apply(state) {
      [now.fixed, now.broke] = state.split(" ").map((s) => clamp(Number(s)));
      draw();
    },
  };
});
