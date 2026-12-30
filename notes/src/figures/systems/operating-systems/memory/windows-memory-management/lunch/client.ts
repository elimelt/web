// Browser side: pick a rule, move the moment of return by slider or by
// dragging across the plot.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { LAST, type Rule } from "./model.ts";
import { areas, bill, reads, when } from "./render.ts";

define("lunch-break", (root) => {
  const plot = part(root, "plot");
  const range = part<HTMLInputElement>(root, "when");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  let drawn = "";

  const draw = eachFrame(() => {
    const rule = radios.find((r) => r.checked)!.value as Rule;
    const k = Number(range.value);
    if (rule !== drawn) {
      part(root, "areas").innerHTML = areas(rule);
      part(root, "reads").textContent = reads(rule);
      drawn = rule;
    }
    part(root, "line").style.left = `${(k / LAST) * 100}%`;
    part(root, "head").innerHTML = `gcc’s 3,640 pages, <b>${when(k)}</b>`;
    part(root, "bill").innerHTML = bill(rule, k);
    range.setAttribute("aria-valuetext", when(k));
  });

  const seek = (event: PointerEvent) => {
    const box = plot.getBoundingClientRect();
    range.value = String(Math.round(((event.clientX - box.left) / box.width) * LAST));
    draw();
  };
  plot.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    plot.setPointerCapture(event.pointerId);
    seek(event);
  });
  plot.addEventListener("pointermove", (event) => {
    if (event.buttons) seek(event);
  });
  range.addEventListener("input", draw);
  for (const r of radios) r.addEventListener("change", draw);
  enable(root);
  draw();
  return {
    /** "oldest 5": a rule and the moment of return. */
    apply(state) {
      const [rule, k] = state.split(" ");
      for (const r of radios) r.checked = r.value === rule;
      range.value = k;
      draw();
    },
  };
});
