// Browser side: the radio buttons pick a recorded cut.

import { define, enable, part } from "#lib/figure.ts";
import { FIRST, type State } from "./model.ts";
import { barHtml, barLabel, countHtml, textHtml } from "./render.ts";

define("cut-window", (root) => {
  let s: State = { ...FIRST };
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];

  const draw = () => {
    const bar = part(root, "bar");
    bar.innerHTML = barHtml(s);
    bar.setAttribute("aria-label", barLabel(s));
    part(root, "text").innerHTML = textHtml(s);
    part(root, "count").innerHTML = countHtml(s);
    const value: Record<string, number> = { "cw-clip": s.clip, "cw-after": s.after, "cw-end": s.end };
    for (const r of radios) r.checked = Number(r.value) === value[r.name] && !(s.whole && r.name !== "cw-clip");
  };

  root.addEventListener("change", (event) => {
    const r = event.target as HTMLInputElement;
    const n = Number(r.value);
    if (r.name === "cw-clip") s.clip = n;
    else {
      // From the whole window, the first margin chosen starts a cut with the other at nothing.
      if (s.whole) s = { ...s, whole: false, after: 0, end: 0 };
      if (r.name === "cw-after") s.after = n;
      else s.end = n;
    }
    draw();
  });
  enable(root);
  draw();
  return {
    /** "whole", or "after,end" */
    apply(state) {
      if (state === "whole") s.whole = true;
      else {
        const [after, end] = state.split(",").map(Number);
        s = { ...s, whole: false, after, end };
      }
      draw();
    },
  };
});
