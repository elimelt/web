// Browser side: every edit runs the shell and the three writes again.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { LINE, LineError, run, WRITES } from "./model.ts";
import { drawing, verdict } from "./render.ts";

define("redirect-line", (root) => {
  const line = part<HTMLInputElement>(root, "line");
  const steps = [...root.querySelectorAll<HTMLButtonElement>("[data-step]")];
  let step = WRITES.length;

  const draw = eachFrame(() => {
    for (const b of steps) b.setAttribute("aria-pressed", `${Number(b.dataset.step) === step}`);
    try {
      const s = run(line.value, step);
      part(root, "draw").innerHTML = drawing(s);
      part(root, "verdict").innerHTML = verdict(s, step);
      root.classList.remove("rl-stale");
    } catch (e) {
      if (!(e instanceof LineError)) throw e;
      part(root, "verdict").textContent = e.message;
      root.classList.add("rl-stale");
    }
  });

  enable(root);
  line.addEventListener("input", draw);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    if (b.dataset.step) step = Number(b.dataset.step);
    else if (b.dataset.add) line.value = `${line.value.trim()} ${b.dataset.add}`.trim().slice(0, LINE);
    else line.value = line.value.trim().replace(/\S+$/, "").trim();
    draw();
  });
  return {
    /** The redirections, and after an @ how many writes have happened. */
    apply(state) {
      const [text, at] = state.split("@");
      line.value = text.trim();
      step = at ? Number(at) : WRITES.length;
      draw();
    },
    target: () => part(root, "draw"),
  };
});
