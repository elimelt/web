import { define, enable, part } from "#lib/figure.ts";
import { STEPS } from "./model.ts";
import { verdict } from "./render.ts";

define("cpu-depth", (root) => {
  const boxes = [...root.querySelectorAll<HTMLInputElement>('input[name="leaves"]')];
  const rows = [...root.querySelectorAll<HTMLElement>(".cd-row")];
  const run = part<HTMLButtonElement>(root, "run");
  const say = part(root, "say");
  let ran = false;

  const draw = () => {
    const marks = boxes.map((b) => b.checked);
    root.classList.toggle("cd-asking", !ran);
    run.textContent = ran ? "Hide the trace" : "Run the guest";
    if (ran) say.innerHTML = verdict(marks);
    else {
      const n = marks.filter(Boolean).length;
      say.textContent = n ? `${n} marked.` : "Mark the instructions that you think stop the guest.";
    }
    rows.forEach((r, i) => r.classList.toggle("cd-off", ran && marks.some(Boolean) && marks[i] !== STEPS[i].depth > 0));
  };

  enable(root);
  draw();
  run.addEventListener("click", () => {
    ran = !ran;
    draw();
  });
  for (const b of boxes) b.addEventListener("change", draw);
  let lit = "";
  return {
    /** The first word of the instructions to light up: "cli", "cpuid". */
    apply(state) {
      ran = true;
      lit = state;
      draw();
      rows.forEach((r, i) => r.classList.toggle("cd-lit", STEPS[i].text.startsWith(lit)));
    },
    target: () => root.querySelector(".cd-lit"),
  };
});
