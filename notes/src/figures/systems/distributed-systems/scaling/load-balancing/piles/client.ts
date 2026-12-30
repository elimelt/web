// Browser side: the slider sends more of the same requests, or takes them back.

import { count } from "#lib/format.ts";
import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SERVERS } from "./model.ts";
import { RUNS, caption, skyline } from "./render.ts";

define("lb-piles", (root) => {
  const many = part<HTMLInputElement>(root, "many");
  const draw = eachFrame(() => {
    const sent = Number(many.value);
    part(root, "sent").textContent = count(sent);
    part(root, "fair").textContent = String(sent / SERVERS);
    RUNS.forEach((_, i) => {
      part(root, `sky${i}`).innerHTML = skyline(i, sent);
      part(root, `caption${i}`).innerHTML = caption(i, sent);
    });
  });
  enable(root);
  many.addEventListener("input", draw);
  return {
    apply(state) {
      many.value = state;
      draw();
    },
  };
});
