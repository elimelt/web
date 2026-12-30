// Browser side: press or drag on a chart, or use the slider, to read off a size.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { PANELS, ROWS, START, nearest } from "./model.ts";
import { bottomOf, leftOf, panelOf, spoken, sum } from "./render.ts";

define("tlb-price", (root) => {
  const slider = part<HTMLInputElement>(root, "size");
  const charts = [...root.querySelectorAll<HTMLElement>("[data-chart]")];
  let at = START;

  const draw = eachFrame(() => {
    const on = panelOf(at);
    charts.forEach((chart, n) => {
      const marks = [...chart.querySelectorAll<HTMLElement>("[data-at], [data-dot]")];
      for (const el of marks) {
        el.hidden = n !== on;
        if (n !== on) continue;
        el.style.left = leftOf(n, at);
        const which = el.dataset.dot as "small" | "big" | undefined;
        if (which) el.style.bottom = bottomOf(n, ROWS[at][which].median);
      }
    });
    for (const [name, value] of Object.entries(sum(at))) part(root, name).textContent = value;
    slider.value = String(at);
    slider.setAttribute("aria-valuetext", spoken(at));
  });
  const move = (i: number) => {
    at = Math.min(ROWS.length - 1, Math.max(0, Math.round(i)));
    draw();
  };

  enable(root);
  root.classList.add("tp-live");
  slider.addEventListener("input", () => move(Number(slider.value)));
  charts.forEach((chart, n) => {
    const plot = chart.querySelector<HTMLElement>(".tp-plot")!;
    const { from, to } = PANELS[n];
    const point = (e: PointerEvent) => {
      const box = plot.getBoundingClientRect();
      const share = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
      move(from + share * (to - from));
    };
    plot.addEventListener("pointerdown", (e) => {
      plot.setPointerCapture?.(e.pointerId);
      point(e);
    });
    plot.addEventListener("pointermove", (e) => {
      if (e.buttons) point(e);
    });
  });

  return { apply: (mib) => move(nearest(Number(mib))) };
});
