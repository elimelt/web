// Browser side of both figures: every state is a recorded boot, so a change
// only picks another recording.

import { define, enable, part } from "#lib/figure.ts";
import { checksPlot, checksSaid } from "./checks.ts";
import { modelsPlot, modelsRows, START, type State } from "./models.ts";

define("preempt-checks", (root) => {
  const slots = [...root.querySelectorAll<HTMLButtonElement>(".pc-slot")];
  let tried = 0;
  const draw = () => {
    for (const s of slots) s.setAttribute("aria-pressed", String((tried & Number(s.dataset.bit)) > 0));
    part(root, "plot").innerHTML = checksPlot(tried);
    part(root, "said").innerHTML = checksSaid(tried);
  };
  for (const s of slots) {
    s.addEventListener("click", () => {
      tried ^= Number(s.dataset.bit);
      draw();
    });
  }
  enable(root);
  return {
    apply(bits) {
      tried = Number(bits) & 7;
      draw();
    },
  };
});

define("preempt-models", (root) => {
  const inputs = [...root.querySelectorAll<HTMLInputElement>("input")];
  let state: State = { ...START };
  const draw = () => {
    for (const i of inputs) i.checked = i.name === "task" ? i.value === state.task : (i.value === "off") === state.off;
    part(root, "plot").innerHTML = modelsPlot(state);
    part(root, "rows").innerHTML = modelsRows(state);
  };
  for (const i of inputs) {
    i.addEventListener("change", () => {
      state = i.name === "task" ? { ...state, task: i.value as State["task"] } : { ...state, off: i.value === "off" };
      draw();
    });
  }
  enable(root);
  return {
    apply(to) {
      state = { task: to.includes("realtime") ? "realtime" : "ordinary", off: to.includes("off") };
      draw();
    },
  };
});
