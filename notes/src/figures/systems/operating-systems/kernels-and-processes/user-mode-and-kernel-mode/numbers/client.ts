// Browser side: a changed number runs the comparisons again.

import { define, enable } from "#lib/figure.ts";
import type { Dial, Level } from "../twelve/model.ts";
import { LINUX, line, meaning, parse, type Setup } from "./model.ts";
import { lineHtml, meaningHtml } from "./render.ts";

define("ring-numbers", (root) => {
  let state: Setup = { ...LINUX };

  const draw = () => {
    for (const input of root.querySelectorAll("input")) input.checked = Number(input.value) === state[input.name as Dial];
    for (const li of root.querySelectorAll<HTMLElement>("[data-line]")) {
      const l = line(li.dataset.line!, state);
      li.innerHTML = lineHtml(l);
      li.classList.toggle("nb-changed", l.changed);
    }
    root.querySelector("[data-part=meaning]")!.innerHTML = meaningHtml(meaning(state));
  };

  enable(root);
  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    state[input.name as Dial] = Number(input.value) as Level;
    draw();
  });
  draw();
  return {
    apply(words) {
      state = parse(words);
      draw();
    },
  };
});
