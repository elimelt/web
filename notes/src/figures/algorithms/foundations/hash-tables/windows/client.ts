// Browser side: the slider under the strip, or a click on a slot, erases another key.

import { define, enable, part } from "#lib/figure.ts";
import { STRIP } from "./model.ts";
import { START, spoken, statusText, stripHtml } from "./render.ts";

define("hash-windows", (root) => {
  const strip = part(root, "strip");
  const slider = part<HTMLInputElement>(root, "slider");
  let slot = START;
  const erase = (to: number) => {
    if (STRIP[to]) slot = to;
    slider.value = String(slot);
    slider.setAttribute("aria-valuetext", spoken(slot));
    strip.innerHTML = stripHtml(slot);
    part(root, "status").innerHTML = statusText(slot);
  };
  slider.addEventListener("input", () => {
    let to = Number(slider.value);
    // A blank slot has no key to erase: go on to the next one that has.
    const step = Math.sign(to - slot);
    while (step && STRIP[to] === false) to += step;
    // Past either end there is none: turn back to the last key.
    while (step && !STRIP[to]) to -= step;
    erase(to);
  });
  strip.addEventListener("click", (event) => {
    const to = (event.target as Element).closest<HTMLElement>("[data-slot]")?.dataset.slot;
    if (to) erase(Number(to));
  });
  enable(root);
  return {};
});
