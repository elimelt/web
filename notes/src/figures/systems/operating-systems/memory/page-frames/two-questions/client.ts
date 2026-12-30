// Browser side: the columns follow whatever is in the text box.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { MACHINES } from "./machines.ts";
import { parse } from "./model.ts";
import { verdict, zonesHtml } from "./render.ts";

define("two-questions", (root) => {
  const text = part<HTMLTextAreaElement>(root, "text");
  const draw = () => {
    part(root, "zones").innerHTML = zonesHtml(text.value);
    part(root, "verdict").innerHTML = verdict(parse(text.value));
  };
  enable(root);
  text.addEventListener("input", eachFrame(draw));
  return {
    apply(state) {
      text.value = MACHINES[state] ?? MACHINES.busy;
      draw();
    },
  };
});
