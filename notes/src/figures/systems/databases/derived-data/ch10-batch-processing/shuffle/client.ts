import { define, enable, part } from "#lib/figure.ts";
import type { Setup } from "./model.ts";
import { picked, sayHtml, START, tableHtml } from "./render.ts";

define("batch-shuffle", (root) => {
  let s: Setup = { ...START };
  const inputs = [...root.querySelectorAll<HTMLInputElement>("input")];
  // Two figures on one page must not share a radio group.
  for (const i of inputs) {
    i.dataset.set = i.name;
    i.name = `${root.id}-${i.name}`;
  }
  const draw = () => {
    const now = picked(s);
    for (const i of inputs) i.checked = now[i.dataset.set!] === i.value;
    part(root, "table").innerHTML = tableHtml(s);
    part(root, "say").innerHTML = sayHtml(s);
  };
  root.addEventListener("change", (event) => {
    const { dataset, value } = event.target as HTMLInputElement;
    if (dataset.set === "early") s = { ...s, early: value === "yes" };
    if (dataset.set === "by") s = { ...s, by: value as Setup["by"] };
    if (dataset.set === "end") s = { ...s, end: value as Setup["end"] };
    draw();
  });
  enable(root);
  draw();
  return {
    /** "turn", "early" (counted twice over) or "both" (counted early, then added). */
    apply(state) {
      s = state === "turn" ? { ...START, by: "turn" } : state === "early" ? { ...START, early: true } : state === "both" ? { ...START, early: true, end: "add" } : { ...START };
      draw();
    },
  };
});
