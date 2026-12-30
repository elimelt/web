import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { noteHtml, rowsHtml } from "./render.ts";

define("shard-names", (root) => {
  const input = part<HTMLInputElement>(root, "name");
  const draw = eachFrame(() => {
    const name = input.value.trim();
    const note = noteHtml(name);
    part(root, "note").innerHTML = note;
    if (!note) part(root, "rows").innerHTML = rowsHtml(name);
  });
  enable(root);
  input.addEventListener("input", draw);
  draw();
  return {
    /** The new server's name. */
    apply(state) {
      input.value = state;
      draw();
    },
  };
});
