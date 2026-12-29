// Browser side: phrases in the text that choose a start, and clicks on the plot.

import { define } from "#lib/figure.ts";
import { nearest } from "./render.ts";

define("window-starts", (root) => {
  const choose = (i: string | number) => {
    const radio = root.querySelector<HTMLInputElement>(`#ws-${i}`);
    if (radio) radio.checked = true;
  };
  const svg = root.querySelector("svg")!;
  svg.addEventListener("click", (e) => {
    const box = svg.getBoundingClientRect();
    choose(nearest((e.clientX - box.left) / box.width));
  });
  return { apply: choose };
});
