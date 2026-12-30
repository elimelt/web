// Browser side: a pressed choice redraws the two paths; a phrase in the text sets both choices.
import { define, enable, part } from "#lib/figure.ts";
import { parse } from "./model.ts";
import { paths } from "./render.ts";

define("rb-whose", (root) => {
  const table = part(root, "paths");
  const group = (name: string) => [...root.querySelectorAll<HTMLInputElement>(`input[name="${root.id}-${name}"]`)];
  const picked = (name: string) => group(name).find((r) => r.checked)?.value;
  const draw = () => {
    const state = `${picked("case")}/${picked("version")}`;
    if (!parse(state) || table.dataset.state === state) return;
    table.dataset.state = state;
    table.innerHTML = paths(state);
  };
  enable(root);
  root.addEventListener("change", draw);
  draw();
  return {
    /** "payout/mended": the case, then the version of the code. */
    apply: (state) => {
      const s = parse(state);
      if (!s) return;
      for (const r of group("case")) r.checked = r.value === s.c;
      for (const r of group("version")) r.checked = r.value === s.v;
      draw();
    },
    target: () => table,
  };
});
