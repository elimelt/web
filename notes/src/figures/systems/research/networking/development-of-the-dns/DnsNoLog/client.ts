// Browser side: two choices of how long to keep things.

import { define, enable, part } from "#lib/figure.ts";
import { barsHtml, logHtml } from "./render.ts";

define("dns-no-log", (root) => {
  const pick = (name: string) => root.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)!;
  const draw = () => {
    const keep = { yes: Number(pick("yes").value), no: Number(pick("no").value) };
    part(root, "bars").innerHTML = barsHtml(keep);
    part(root, "log").innerHTML = logHtml(keep);
  };
  root.addEventListener("change", draw);
  enable(root);
  draw();
  return {
    /** Two numbers of minutes: how long to keep who runs a domain, and a "no". */
    apply(state) {
      const [yes, no] = state.split(" ");
      for (const [name, value] of [["yes", yes], ["no", no]])
        root.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!.checked = true;
      draw();
    },
  };
});
