// Shows the recorded lines for the chosen number of cores.

import { define, enable, part } from "#lib/figure.ts";
import { CORES } from "./model.ts";
import { labels, lines, note, OPENING, type State } from "./render.ts";

define("share-or-ask", (root) => {
  const s: State = { ...OPENING };
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="cores"]')];

  const draw = (cores: number) => {
    s.cores = cores;
    part(root, "lines").innerHTML = lines(s);
    part(root, "words").innerHTML = labels(s);
    const text = note(s);
    if (part(root, "note").textContent !== text) part(root, "note").textContent = text;
    for (const r of radios) r.checked = Number(r.value) === s.cores;
  };

  for (const r of radios) r.addEventListener("change", () => draw(Number(r.value)));
  enable(root);
  root.setAttribute("data-live", "");
  return {
    /** "4" shows the recorded lines for four cores. */
    apply(state) {
      if (CORES.includes(Number(state))) draw(Number(state));
    },
  };
});
