// Browser side: any byte, and a file in one run or in pieces.

import { define, enable, part } from "#lib/figure.ts";
import { count } from "#lib/format.ts";
import { SIZE, parse, type Layout } from "./model.ts";
import { START, waysHtml, whereHtml } from "./render.ts";

define("byte-finder", (root) => {
  const input = part<HTMLInputElement>(root, "byte");
  const layouts = [...root.querySelectorAll<HTMLInputElement>('input[name="layout"]')];
  // Radio buttons of two copies of the figure must not form one group.
  if (root.id) for (const l of layouts) l.name = `${root.id}-layout`;
  let byte = START;

  const draw = () => {
    const typed = parse(input.value);
    if (typed !== null) byte = typed;
    part(root, "where").textContent = typed === null ? `isn’t in this file, which has bytes 0 to ${count(SIZE - 1)}.` : whereHtml(byte);
    part(root, "ways").innerHTML = waysHtml(byte, layouts.find((l) => l.checked)!.value as Layout);
    root.classList.toggle("bf-stale", typed === null);
  };
  input.addEventListener("input", draw);
  for (const l of layouts) l.addEventListener("change", draw);
  enable(root);
  return {
    // "5000000 run"
    apply: (state) => {
      const [at, layout] = state.split(" ");
      input.value = count(Number(at));
      for (const l of layouts) l.checked = l.value === layout;
      draw();
    },
  };
});
