// Browser side: every edit loads and runs the program again.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { CError } from "./c.ts";
import { type Program, STATES, play } from "./model.ts";
import { memoryHtml, programHtml, verdictHtml } from "./render.ts";

define("core-contest", (root) => {
  const source = part<HTMLTextAreaElement>(root, "source");
  const tick = part<HTMLInputElement>(root, "tick");
  const programs = [...root.querySelectorAll<HTMLInputElement>('input[name="program"]')];

  const draw = eachFrame(() => {
    const program = programs.find((p) => p.checked)!.value as Program;
    source.rows = Math.min(24, Math.max(6, source.value.split("\n").length));
    try {
      if (!/^\d+$/.test(tick.value.trim())) throw new CError("what a tick adds has to be a whole number");
      const r = play(source.value, BigInt(tick.value.trim()), program);
      part(root, "verdict").innerHTML = verdictHtml(r);
      part(root, "patched").innerHTML = programHtml(r, program);
      part(root, "memory").innerHTML = memoryHtml(r);
      root.classList.remove("cc-stale");
    } catch (e) {
      if (!(e instanceof CError)) throw e;
      part(root, "verdict").textContent = `Your kernel doesn’t compile yet: ${e.message}.`;
      root.classList.add("cc-stale");
    }
  });
  source.addEventListener("input", draw);
  tick.addEventListener("input", draw);
  for (const p of programs) p.addEventListener("change", draw);
  enable(root);
  return {
    apply(name) {
      const state = STATES[name];
      source.value = state.source;
      tick.value = state.perTick;
      for (const p of programs) p.checked = p.value === state.program;
      draw();
    },
  };
});
