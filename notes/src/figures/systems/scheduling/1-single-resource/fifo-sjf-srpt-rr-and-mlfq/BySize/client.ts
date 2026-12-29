// Browser side: the slider, or a press on the chart, picks a job length.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { ROWS, span, type Key } from "./model.ts";
import { EXTRA, PHONE, SETS, WIDE, head, lines, mark, px, table, upright, type SetName } from "./render.ts";

define("policy-by-size", (root) => {
  const base: Key[] = SETS[root.dataset.set as SetName];
  const slider = part<HTMLInputElement>(root, "row");
  const boxes = [...root.querySelectorAll<HTMLInputElement>(".bs-extra input")];
  let shown = "";

  const draw = eachFrame(() => {
    const row = Number(slider.value);
    const keys = [...base, ...EXTRA.filter((k) => boxes.some((b) => b.name === k && b.checked))];
    slider.setAttribute("aria-valuetext", span(ROWS[row].size));
    for (const box of [WIDE, PHONE]) {
      const svg = root.querySelector(`.${box.cls}`)!;
      if (shown !== keys.join()) svg.querySelector("[data-lines]")!.innerHTML = lines(box, keys);
      svg.querySelector("[data-upright]")!.innerHTML = upright(box, row);
      svg.querySelector("[data-mark]")!.innerHTML = mark(box, row, keys);
    }
    shown = keys.join();
    part(root, "head").innerHTML = head(row);
    part(root, "table").innerHTML = table(row, keys);
  });

  const aim = (event: PointerEvent) => {
    const svg = event.currentTarget as SVGSVGElement;
    const box = svg.classList.contains(WIDE.cls) ? WIDE : PHONE;
    const rect = svg.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * box.w;
    let best = 0;
    ROWS.forEach((r, i) => {
      if (Math.abs(px(box, r.size) - x) < Math.abs(px(box, ROWS[best].size) - x)) best = i;
    });
    if (String(best) !== slider.value) {
      slider.value = String(best);
      draw();
    }
  };
  for (const svg of root.querySelectorAll<SVGSVGElement>(".bs-chart svg")) {
    svg.addEventListener("pointerdown", (event) => {
      svg.setPointerCapture(event.pointerId);
      aim(event);
    });
    svg.addEventListener("pointermove", (event) => {
      if (event.buttons) aim(event);
    });
  }
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  for (const b of boxes) b.addEventListener("change", draw);
  return {
    /** "10" picks a row; "6 mlfq mlfq16" also sets which extra lines show. */
    apply(state) {
      const [row, ...extra] = state.split(" ");
      slider.value = row;
      for (const b of boxes) b.checked = extra.includes(b.name);
      draw();
    },
  };
});
