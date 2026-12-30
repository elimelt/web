// Browser side: two groups of radio buttons, and everything else follows.

import { define, enable, part } from "#lib/figure.ts";
import { run, steps, type Fix, type Step } from "./model.ts";
import { FIRST, loopHtml, pageHtml, recordHtml, traceHtml, verdict } from "./render.ts";

define("rtz-fix-review", (root) => {
  let { fix, at } = FIRST;

  const draw = (focus = false) => {
    if (!steps(fix).includes(at)) at = "store";
    const o = run(fix, at);
    root.querySelector<HTMLInputElement>(`[name="fix"][value="${fix}"]`)!.checked = true;
    part(root, "loop").innerHTML = loopHtml(fix, at, true);
    part(root, "trace").innerHTML = traceHtml(fix, o);
    part(root, "page").innerHTML = pageHtml(o);
    part(root, "verdict").textContent = verdict(fix, o);
    part(root, "record").innerHTML = recordHtml(fix);
    if (focus) root.querySelector<HTMLInputElement>('[name="at"]:checked')!.focus({ preventScroll: true });
  };

  enable(root);
  draw();
  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.name === "fix") fix = input.value as Fix;
    else at = input.value as Step;
    draw(input.name === "at");
  });

  return {
    /** A fix and a place, as in "reload store". */
    apply(state) {
      [fix, at] = state.split(" ") as [Fix, Step];
      draw();
    },
  };
});
