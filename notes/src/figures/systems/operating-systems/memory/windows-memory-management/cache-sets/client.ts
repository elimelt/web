// Browser side: type or step a stride, tap a bar, or switch the page size.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { clamp, pass, type Pages } from "./model.ts";
import { FIRST, bars, cells, reading } from "./render.ts";

define("stride-sets", (root) => {
  const stride = part<HTMLInputElement>(root, "stride");
  const chart = part(root, "bars");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

  const draw = eachFrame(() => {
    if (stride.value.trim() === "") return;
    const s = clamp(stride.value);
    const pages = radios.find((r) => r.checked)!.value as Pages;
    const p = pass(s, pages);
    chart.innerHTML = bars(s, pages);
    part(root, "cells").innerHTML = cells(p);
    part(root, "reading").innerHTML = reading(s, pages, p);
  });

  stride.addEventListener("input", draw);
  stride.addEventListener("change", () => {
    stride.value = String(clamp(stride.value));
    draw();
  });
  for (const r of radios) r.addEventListener("change", draw);
  const pick = (event: PointerEvent) => {
    const box = chart.getBoundingClientRect();
    const n = chart.childElementCount;
    const i = Math.floor(((event.clientX - box.left) / box.width) * n);
    stride.value = String(FIRST + Math.min(n - 1, Math.max(0, i)));
    draw();
  };
  chart.addEventListener("pointerdown", (event) => {
    chart.setPointerCapture(event.pointerId);
    pick(event);
  });
  chart.addEventListener("pointermove", (event) => {
    if (event.buttons) pick(event);
  });
  enable(root);
  draw();
  return {
    /** "705" or "704 2m": a stride and, if given, the page size. */
    apply(state) {
      const [s, pages] = state.split(" ");
      stride.value = s;
      if (pages) for (const r of radios) r.checked = r.value === pages;
      draw();
    },
  };
});
