// Browser side: assembles the filter as it is typed and runs it over every call.
import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { FILTERS, type FilterName } from "./model.ts";
import { results } from "./render.ts";

define("seccomp-bench", (root) => {
  const source = part<HTMLTextAreaElement>(root, "source");
  const status = part(root, "status");
  const rows = part(root, "rows");
  const draw = () => {
    const r = results(source.value);
    if (rows.innerHTML !== r.rows) rows.innerHTML = r.rows;
    status.innerHTML = r.error || r.status;
    status.classList.toggle("bad", r.error !== "");
    source.setAttribute("aria-invalid", String(r.error !== ""));
  };
  source.addEventListener("input", eachFrame(draw));
  enable(root);
  draw();
  return {
    apply: (name) => {
      source.value = FILTERS[name as FilterName] ?? source.value;
      draw();
    },
  };
});
