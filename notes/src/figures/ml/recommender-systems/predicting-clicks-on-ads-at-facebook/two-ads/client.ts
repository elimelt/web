// Browser side: how many non-clicks are kept, and what is done about it.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { FIXES, KEEP, auction, type Fix } from "./model.ts";
import { fixLabel, kept, lanesHtml, metricsHtml } from "./render.ts";

define("click-two-ads", (root) => {
  const slider = part<HTMLInputElement>(root, "keep");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  // Two copies of the figure on a page must not share a radio group.
  const group = `fix-${root.id || "two-ads"}`;
  for (const r of radios) r.name = group;

  const draw = eachFrame(() => {
    const keep = KEEP[Number(slider.value)];
    const fix = (radios.find((r) => r.checked)?.value ?? "none") as Fix;
    const o = auction(keep, fix);
    part<HTMLOutputElement>(root, "kept").value = kept(keep);
    slider.setAttribute("aria-valuetext", `${kept(keep)}, ${["sofa", "mug"][o.winner]} wins`);
    for (const f of FIXES) part(root, `label-${f}`).textContent = fixLabel(f, keep, o);
    part(root, "was").hidden = fix === "none";
    part(root, "lanes").innerHTML = lanesHtml(o, fix, keep);
    part(root, "metrics").innerHTML = metricsHtml(o);
  });
  enable(root);
  draw();
  root.addEventListener("input", draw);
  return {
    /** "40 average": non-clicks kept, and the correction. */
    apply(state) {
      const [keep, fix] = state.split(" ");
      slider.value = String(KEEP.indexOf(Number(keep)));
      for (const r of radios) r.checked = r.value === fix;
      draw();
    },
  };
});
