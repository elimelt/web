// Browser side: unticking a part strikes its lines and looks up what the
// kernel without it printed for each program.

import { define, enable, part } from "#lib/figure.ts";
import { DEFENCES, bit, has, outcome, parse, type State } from "./model.ts";
import { START, countText, detailHtml } from "./render.ts";

define("break-the-kernel", (root) => {
  const runs: string[][] = JSON.parse(root.querySelector("[data-runs]")!.textContent!);
  let state: State = { ...START };

  const draw = () => {
    const row = runs[state.mask];
    for (const d of DEFENCES) {
      const there = has(state.mask, d);
      part<HTMLInputElement>(root, d).checked = there;
      for (const el of root.querySelectorAll(`[data-defence="${d}"]`)) el.classList.toggle("kb-out", !there);
    }
    for (const el of root.querySelectorAll<HTMLElement>("[data-program]")) {
      const n = Number(el.dataset.program);
      const o = outcome(row[n]);
      el.classList.toggle("kb-won", o.won);
      el.querySelector("[data-got]")!.textContent = o.got;
      el.querySelector("input")!.checked = n === state.program;
    }
    for (const el of root.querySelectorAll<HTMLElement>("[data-code]")) el.hidden = Number(el.dataset.code) !== state.program;
    part(root, "count").textContent = countText(row);
    part(root, "detail").innerHTML = detailHtml(row, state);
  };

  enable(root);
  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.type === "radio") state.program = Number(input.value);
    else state.mask ^= bit(input.name as (typeof DEFENCES)[number]);
    draw();
  });
  draw();
  return {
    apply(words) {
      state = parse(words);
      draw();
    },
    target: () => root.querySelector(".kb-programs"),
  };
});
