// Browser side: phrases in the text that choose a start, and clicks on the plot.

import { define } from "#lib/figure.ts";

define("window-starts", (root) => {
  const choose = (i: string | number) => {
    const radio = root.querySelector<HTMLInputElement>(`#ws-${i}`);
    if (radio) radio.checked = true;
  };
  const svg = root.querySelector("svg")!;
  svg.addEventListener("click", (e) => {
    const box = svg.getBoundingClientRect();
    choose(Math.floor(((e.clientX - box.left) / box.width) * 7));
  });
  return { apply: choose };
});
