// Browser side: a changed phrase looks up the run recorded for those rules.

import { define, part } from "#lib/figure.ts";
import type { Rules } from "./model.ts";
import { runSvg, START, verdictHtml, type Mode } from "./render.ts";

define("rule-text", (root) => {
  const base = START[root.dataset.mode as Mode];
  const picks = [...root.querySelectorAll<HTMLSelectElement>("select")];

  const draw = () => {
    const chosen = Object.fromEntries(picks.map((p) => [p.name, p.name === "wait" || p.name === "need" ? Number(p.value) : p.value]));
    const rules = { ...base, ...chosen } as Rules;
    part(root, "run").innerHTML = runSvg(rules);
    part(root, "verdict").innerHTML = verdictHtml(rules);
    for (const p of picks) p.classList.toggle("rt-changed", root.dataset.mode === "all" && p.value !== String(base[p.name as keyof Rules]));
  };
  for (const p of picks) {
    p.disabled = false;
    p.addEventListener("change", draw);
  }
  draw();
  return {
    /** "value=some need=1": those phrases, and every other as it was at the start. */
    apply(state) {
      const set = new Map(state.split(" ").filter(Boolean).map((s) => s.split("=") as [string, string]));
      for (const p of picks) p.value = set.get(p.name) ?? String(base[p.name as keyof Rules]);
      draw();
    },
    target: () => part(root, "run"),
  };
});
