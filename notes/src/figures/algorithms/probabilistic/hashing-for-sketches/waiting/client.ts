// Browser side: the slider, or a finger on the curve, sets the multiplier.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { countBy, multiplied } from "./model.ts";
import { HIGH, HIGH_NARROW, LOW, POINTS, cut, teeth, ticks, x, y } from "./render.ts";

define("hash-waiting", (root) => {
  const slider = part<HTMLInputElement>(root, "multiplier");
  const land = part(root, "land");
  const what = part(root, "what");
  const narrow = matchMedia("(max-width: 640px)");
  let high = HIGH;
  let random = false;
  const draw = eachFrame(() => {
    const a = Number(slider.value);
    const points = random ? POINTS : multiplied(a);
    const count = Math.round(countBy(points));
    what.innerHTML = random ? "64 random points" : `0 to 63, times <output name="times">${a.toFixed(3)}</output>`;
    part<HTMLOutputElement>(root, "count").value = String(count);
    part(root, "teeth").setAttribute("d", teeth(points));
    part(root, "ticks").setAttribute("d", ticks(points));
    part(root, "cut").hidden = !cut(points);
    root.toggleAttribute("data-random", random);
    part(root, "here").style.setProperty("--x", `${x(a) * 100}%`);
    // the marker stays with the multiplier, dimmed, while random points are shown
    part(root, "dot").style.top = `${y(random ? countBy(multiplied(a)) : count) * 100}%`;
    slider.setAttribute("aria-valuetext", random ? `64 random points, the estimate is ${count}` : `${a.toFixed(3)}, the estimate is ${count}`);
  });
  const set = (value: number) => {
    random = false;
    slider.value = String(value);
    draw();
  };
  const fit = () => {
    high = narrow.matches ? HIGH_NARROW : HIGH;
    slider.max = String(high);
    draw();
  };
  narrow.addEventListener("change", fit);
  fit();
  enable(root);
  slider.addEventListener("input", () => set(Number(slider.value)));
  const point = (e: PointerEvent) => {
    const box = land.getBoundingClientRect();
    set(LOW + (Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1)) * (high - LOW));
  };
  land.addEventListener("pointerdown", (e) => {
    land.setPointerCapture(e.pointerId);
    point(e);
  });
  land.addEventListener("pointermove", (e) => {
    if (e.buttons) point(e);
  });
  return {
    apply(state) {
      if (state === "random") {
        random = true;
        draw();
      } else set(Number(state));
    },
  };
});
