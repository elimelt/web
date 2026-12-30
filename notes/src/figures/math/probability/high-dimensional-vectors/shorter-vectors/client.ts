// Browser side: choose a section, and how many numbers are kept of every vector.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { count } from "#lib/format.ts";
import { DATA } from "./model.ts";
import { START, ordinal, rows, view } from "./render.ts";

define("pb-shorter-vectors", (root) => {
  const query = part<HTMLSelectElement>(root, "query");
  const slider = part<HTMLInputElement>(root, "k");

  const draw = () => {
    const q = DATA.queries[Number(query.value)];
    const k = Number(slider.value);
    const v = view(q, k);
    part(root, "before").setAttribute("d", v.before);
    part(root, "after").setAttribute("d", v.after);
    v.lines.forEach(([a, b], i) => {
      const line = part(root, `line${i}`);
      line.setAttribute("x1", `${a}`);
      line.setAttribute("x2", `${b}`);
    });
    for (const name of ["kept", "kept2"]) part(root, name).textContent = count(DATA.ks[k]);
    part(root, "rows").innerHTML = rows(q, k);
    slider.setAttribute("aria-valuetext", `${DATA.ks[k]} numbers, the nearest section is now ${ordinal(q.near[0].rank[k])}`);
  };

  enable(root);
  query.value = `${START.query}`;
  slider.value = `${START.k}`;
  query.addEventListener("change", draw);
  slider.addEventListener("input", eachFrame(draw));
  draw();
  return {
    /** "1000", or "1000 2" to choose a section too. */
    apply(state) {
      const [k, q] = state.split(" ").map(Number);
      slider.value = `${DATA.ks.indexOf(k)}`;
      if (q !== undefined) query.value = `${q}`;
      draw();
    },
  };
});
