// Browser side: picks a kernel and one change to it, and redraws the four times.

import { define, enable, part } from "#lib/figure.ts";
import { CASES } from "./model.ts";
import { casesHtml, changesHtml, tracksHtml, verdictHtml } from "./render.ts";

define("kernel-costs", (root) => {
  let kernel = CASES[0].id;
  let change = "as";
  const draw = (all: boolean) => {
    if (all) {
      part(root, "what").textContent = CASES.find((c) => c.id === kernel)!.what;
      part(root, "changes").innerHTML = changesHtml(kernel, change, false);
    }
    part(root, "tracks").innerHTML = tracksHtml(kernel, change);
    part(root, "verdict").innerHTML = verdictHtml(kernel, change);
  };
  enable(root);
  root.addEventListener("change", (event) => {
    const el = event.target as HTMLInputElement;
    const isCase = el.name === "kc-case";
    if (isCase) [kernel, change] = [el.value, "as"];
    else change = el.value;
    draw(isCase);
  });
  return {
    /** "product/tile": a kernel and a change to it. */
    apply(state) {
      [kernel, change] = state.split("/");
      part(root, "cases").innerHTML = casesHtml(kernel, false);
      draw(true);
    },
  };
});
