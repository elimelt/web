// Browser side: press or drag anywhere on the strips, or use the arrow keys
// on the handle, to move the freeze.

import { define, eachFrame, part } from "#lib/figure.ts";
import { FIRST, FROM, LAST, START, TO } from "./model.ts";
import { left, seconds, spoken, strip } from "./render.ts";

define("lt-freeze", (root) => {
  const plot = part(root, "plot");
  const handle = part(root, "freeze");
  const strips = [...root.querySelectorAll<HTMLElement>("[data-strip]")];
  let at = START;

  const draw = eachFrame(() => {
    handle.style.left = left(at);
    handle.setAttribute("aria-valuenow", ((at - FROM) / 1000).toFixed(2));
    handle.setAttribute("aria-valuetext", spoken(at));
    strips.forEach((el, i) => {
      const s = strip(i, at);
      el.querySelector("path.lf-extra")!.setAttribute("d", s.extra);
      el.querySelector("path.lf-line")!.setAttribute("d", s.line);
      const back = el.querySelector<HTMLElement>(".lf-back")!;
      back.style.left = left(at + s.back);
      back.querySelector("b")!.textContent = seconds(s.back);
      back.querySelector("span")!.textContent = `${s.late} late`;
    });
  });
  const move = (t: number) => {
    at = Math.round(Math.min(LAST, Math.max(FIRST, t)));
    draw();
  };

  handle.tabIndex = 0;
  root.classList.add("lf-live");
  const point = (e: PointerEvent) => {
    const box = plot.getBoundingClientRect();
    move(FROM + ((e.clientX - box.left) / box.width) * (TO - FROM));
  };
  plot.addEventListener("pointerdown", (e) => {
    plot.setPointerCapture?.(e.pointerId);
    point(e);
  });
  plot.addEventListener("pointermove", (e) => {
    if (e.buttons) point(e);
  });
  handle.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -25, ArrowDown: -25, ArrowRight: 25, ArrowUp: 25, PageDown: -250, PageUp: 250 }[e.key];
    if (e.key === "Home") move(FIRST);
    else if (e.key === "End") move(LAST);
    else if (step) move(at + step);
    else return;
    e.preventDefault();
  });

  return {
    apply(state) {
      if (state === "line") root.classList.toggle("lf-lined");
      else move(FROM + Number(state));
    },
  };
});
