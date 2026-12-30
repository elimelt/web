// Browser side: a pattern to type.

import { define, enable, part } from "#lib/figure.ts";
import { START, clean } from "./model.ts";
import { table } from "./render.ts";

define("pb-mart-pattern", (root) => {
  const input = part<HTMLInputElement>(root, "pattern");
  const draw = () => {
    const pattern = clean(input.value);
    if (pattern !== input.value) input.value = pattern;
    part(root, "table").innerHTML = table(pattern);
  };
  const set = (pattern: string) => {
    input.value = pattern;
    draw();
  };
  enable(root);
  input.addEventListener("input", draw);
  set(START);
  return { apply: set };
});
