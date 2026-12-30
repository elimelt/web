import { define, enable, part } from "#lib/figure.ts";
import { STEPS } from "./model.ts";
import { button } from "./render.ts";

define("cpu-depth", (root) => {
  const rows = [...root.querySelectorAll<HTMLElement>(".cd-row")];
  const swap = part<HTMLButtonElement>(root, "swap");
  let glosses = false;

  const draw = () => {
    root.classList.toggle("cd-glosses", glosses);
    swap.textContent = button(glosses);
  };

  enable(root);
  swap.addEventListener("click", () => {
    glosses = !glosses;
    draw();
  });
  return {
    /** The first word of the instructions to light up: "cli", "cpuid". */
    apply(state) {
      glosses = false;
      draw();
      rows.forEach((r, i) => r.classList.toggle("cd-lit", STEPS[i].text.startsWith(state)));
    },
    target: () => root.querySelector(".cd-lit"),
  };
});
