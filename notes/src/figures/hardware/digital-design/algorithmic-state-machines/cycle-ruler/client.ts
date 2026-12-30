import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { parse } from "./model.ts";
import { rowsHtml } from "./render.ts";

define("gcd-cycle-ruler", (root) => {
  const x = part<HTMLInputElement>(root, "x");
  const y = part<HTMLInputElement>(root, "y");
  const draw = eachFrame(() => {
    const [a, b] = [parse(x.value), parse(y.value)];
    x.setAttribute("aria-invalid", `${a === null}`);
    y.setAttribute("aria-invalid", `${b === null}`);
    // A half-typed number leaves the last good rows standing.
    part(root, "bad").textContent = a && b ? "" : "Whole numbers from 1 to 255.";
    if (a && b) part(root, "rows").innerHTML = rowsHtml(a, b);
  });
  enable(root);
  root.addEventListener("input", draw);
  return {
    apply(state) {
      [x.value, y.value] = state.split(" ");
      draw();
    },
  };
});
