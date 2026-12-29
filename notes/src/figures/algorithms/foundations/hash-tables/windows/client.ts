// Browser side: a click on a key erases that one instead. The arrow keys go
// from key to key, so that the strip is one stop for Tab and not 35.

import { define, enable, part } from "#lib/figure.ts";
import { STRIP } from "./model.ts";
import { START, statusText, stripHtml } from "./render.ts";

define("hash-windows", (root) => {
  const strip = part(root, "strip");
  let slot = START;
  const erase = (to: number) => {
    slot = to;
    strip.innerHTML = stripHtml(slot, true);
    part(root, "status").innerHTML = statusText(slot);
    strip.querySelector<HTMLElement>(`[data-slot="${slot}"]`)?.focus({ preventScroll: true });
  };
  strip.addEventListener("click", (event) => {
    const to = (event.target as Element).closest<HTMLElement>("[data-slot]")?.dataset.slot;
    if (to) erase(Number(to));
  });
  strip.addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    let to = slot + step;
    while (to in STRIP && !STRIP[to]) to += step;
    if (STRIP[to]) erase(to);
  });
  enable(root);
  return {};
});
