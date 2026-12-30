// Browser side: point at the image, or use the arrow keys, to move the filter.

import { define, eachFrame, part } from "#lib/figure.ts";
import { inside, OPENING, type Place } from "./model.ts";
import { parts } from "./render.ts";

define("cnn-filter", (root) => {
  const pad = part(root, "image");
  const map = part(root, "map");
  let place: Place = OPENING;
  const draw = eachFrame(() => {
    const html = parts(place);
    for (const name of ["image", "patch", "sum", "map"] as const) part(root, name).innerHTML = html[name];
  });
  const go = (p: Place) => {
    place = inside(p);
    draw();
  };
  for (const area of [pad, map])
    for (const type of ["pointerdown", "pointermove"] as const)
      area.addEventListener(type, (e) => {
        const r = area.getBoundingClientRect();
        go({ y: Math.floor(((e.clientY - r.top) / r.height) * 28), x: Math.floor(((e.clientX - r.left) / r.width) * 28) });
      });
  pad.tabIndex = 0;
  pad.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!step) return;
    e.preventDefault();
    go({ y: place.y + step[0], x: place.x + step[1] });
  });
  root.setAttribute("data-live", "");
  return {
    apply(state) {
      const [y, x] = state.split(",").map(Number);
      go({ y, x });
    },
  };
});
