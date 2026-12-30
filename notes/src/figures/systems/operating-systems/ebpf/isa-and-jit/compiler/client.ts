// Browser side: the program is compiled again at every change.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { MOST, START, run } from "./model.ts";
import { footHtml, rowsHtml } from "./render.ts";

define("bpf-compiler", (root) => {
  const program = part<HTMLTextAreaElement>(root, "program");
  const draw = eachFrame(() => {
    const lines = program.value.split("\n").length;
    const r = run(program.value);
    program.rows = Math.max(3, Math.min(lines, MOST));
    part(root, "out").innerHTML = rowsHtml(r);
    part(root, "foot").textContent = footHtml(r, lines);
  });
  enable(root);
  program.addEventListener("input", draw);
  return {
    /** The first line of the starting program becomes the one named. */
    apply(state) {
      program.value = [state, ...START.split("\n").slice(1)].join("\n");
      draw();
    },
  };
});
