// Browser side: the two sliders and the box redraw the bars.

import { define, enable, part } from "#lib/figure.ts";
import { START, type Setting } from "./model.ts";
import { rowsHtml, verdict } from "./render.ts";

define("pb-handover", (root) => {
  const s2 = part<HTMLInputElement>(root, "s2");
  const s3 = part<HTMLInputElement>(root, "s3");
  const alone = part<HTMLInputElement>(root, "alone");
  const draw = () => {
    const x: Setting = { s2: Number(s2.value), s3: Number(s3.value), alone: alone.checked };
    for (const heir of ["S2", "S3"] as const) {
      part(root, `rows-${heir}`).innerHTML = rowsHtml(heir, x);
      const words = verdict(heir, x);
      const said = part(root, `said-${heir}`);
      if (said.innerHTML !== words) said.innerHTML = words;
    }
  };
  for (const el of [s2, s3, alone]) el.addEventListener("input", draw);
  enable(root);
  draw();
  let shown: Element | null = null;
  return {
    // "S2 6 2" or "S2 6 2 alone": the pair of bars the sentence is about, when
    // S2 and S3 hear, and whether S1 reads alone.
    apply: (state) => {
      const [heir, a = START.s2, b = START.s3, flag] = state.split(" ");
      s2.value = String(a);
      s3.value = String(b);
      alone.checked = flag === "alone";
      draw();
      shown = root.querySelector(`[data-heir="${heir}"]`);
    },
    target: () => shown,
  };
});
