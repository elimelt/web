import { define, part } from "#lib/figure.ts";
import { type Step, parse, run, sensible } from "./model.ts";
import { MOST, PAGES, START, addHtml, rowsHtml, totalHtml } from "./render.ts";

define("fault-program", (root) => {
  let steps: Step[] = START;
  const add = part(root, "add");

  const draw = () => {
    const rows = run(steps, PAGES);
    part(root, "rows").innerHTML = rowsHtml(rows, true);
    part(root, "total").innerHTML = totalHtml(rows);
    add.innerHTML = `<span>Add a step</span>${addHtml(rows)}`;
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    const { add: code, remove } = b.dataset;
    if (code && steps.length < MOST) steps = [...steps, ...parse(code)];
    if (remove) steps = sensible(steps.filter((_, i) => i !== Number(remove)));
    draw();
    // The pressed button was drawn again: keep the keyboard where it was.
    const again = code ? add.querySelector<HTMLElement>(`[data-add="${code}"]:not(:disabled)`) : root.querySelector<HTMLElement>(`[data-remove="${Math.min(Number(remove), steps.length - 1)}"]`);
    (again ?? add.querySelector<HTMLElement>("button:not(:disabled)") ?? root.querySelector<HTMLElement>("[data-remove]"))?.focus();
  });
  add.hidden = false;
  draw();
  return {
    /** A program in the notation of step_faults.c. */
    apply(state) {
      steps = parse(state);
      draw();
    },
  };
});
