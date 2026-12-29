// Browser side: a changed phrase looks up the run recorded for those rules.

import { define, part } from "#lib/figure.ts";
import type { Rules } from "./model.ts";
import { BASE, keyHtml, runSvg, START, verdictHtml, type Mode } from "./render.ts";

define("rule-text", (root) => {
  const mode = root.dataset.mode as Mode;
  const base = BASE[mode];
  const picks = [...root.querySelectorAll<HTMLSelectElement>("select")];

  const draw = () => {
    const chosen = Object.fromEntries(picks.map((p) => [p.name, p.name === "wait" || p.name === "need" ? Number(p.value) : p.value]));
    const rules = { ...base, ...chosen } as Rules;
    part(root, "run").innerHTML = runSvg(rules);
    part(root, "key").innerHTML = keyHtml(rules);
    part(root, "verdict").innerHTML = verdictHtml(rules);
  };
  for (const p of picks) {
    p.disabled = false;
    p.addEventListener("change", draw);
  }
  // The markup shows the opening rules without the reason. A browser may have kept other choices over a reload.
  if (picks.some((p) => p.value !== String(START[mode][p.name as keyof Rules]))) draw();
  return {
    /** "value=some need=1": those phrases, and every other as the paper has it. */
    apply(state) {
      const set = new Map(state.split(" ").filter(Boolean).map((s) => s.split("=") as [string, string]));
      for (const p of picks) p.value = set.get(p.name) ?? String(base[p.name as keyof Rules]);
      draw();
    },
    // The sentence, where the phrases have changed. The run is right under it.
    target: () => part(root, "rules"),
  };
});
