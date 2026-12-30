import { define, enable, part } from "#lib/figure.ts";
import { ALL, STEP, type Action } from "./model.ts";
import { START, letText, strips, verdict } from "./render.ts";

define("admission-outage", (root) => {
  const range = part<HTMLInputElement>(root, "letIn");
  const said = part<HTMLOutputElement>(root, "let");
  const double = part<HTMLButtonElement>(root, "double");
  const restart = part<HTMLButtonElement>(root, "restart");
  let action: Action = { ...START };

  const show = (next: Partial<Action>) => {
    action = { ...action, ...next };
    range.value = String(action.letIn);
    said.value = letText(action);
    range.setAttribute("aria-valuetext", letText(action));
    double.setAttribute("aria-pressed", String(action.double));
    restart.setAttribute("aria-pressed", String(action.restart));
    part(root, "strips").innerHTML = strips(action);
    part(root, "verdict").innerHTML = verdict(action);
  };
  enable(root);
  range.addEventListener("input", () => show({ letIn: Number(range.value) }));
  double.addEventListener("click", () => show({ double: !action.double }));
  restart.addEventListener("click", () => show({ restart: !action.restart }));
  // A browser may restore the slider when the reader comes back to the page.
  if (Number(range.value) !== action.letIn) show({ letIn: Number(range.value) });

  return {
    /** "300", "1400 double", "0 restart" */
    apply(state) {
      const words = state.split(" ");
      const letIn = Math.round(Number(words[0]) / STEP) * STEP;
      show({ letIn: Math.max(0, Math.min(ALL, letIn)), double: words.includes("double"), restart: words.includes("restart") });
    },
  };
});
