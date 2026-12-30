// The inputs above the table; every <Answer> on the page follows them.

import { define, enable } from "#lib/figure.ts";
import { START, type Input, type Key } from "./model.ts";
import { show } from "./render.ts";

define("queue-sheet", (root) => {
  const fields = [...root.querySelectorAll<HTMLInputElement>("input")];
  const input: Input = { ...START };
  const draw = () => {
    for (const field of fields) {
      // An empty or impossible entry keeps the last good number.
      const ok = field.value !== "" && field.checkValidity();
      field.setAttribute("aria-invalid", String(!ok));
      if (ok) input[field.name as keyof Input] = Number(field.value);
    }
    for (const cell of document.querySelectorAll<HTMLElement>("queue-answer")) cell.textContent = show(cell.dataset.of as Key, input);
  };
  enable(root);
  root.addEventListener("input", draw);
  draw();
  return {
    apply(state) {
      const v = state.split(" ");
      fields.forEach((field, i) => (field.value = v[i] ?? field.value));
      draw();
    },
  };
});
