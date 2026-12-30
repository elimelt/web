import { define, enable, part } from "#lib/figure.ts";
import { flip, PATHS, START, type Input, type State } from "./model.ts";
import { buttonsHtml, muxSvg, sayHtml, sayWhole } from "./render.ts";

define("sv-lost-else", (root) => {
  let s: State = START;
  const inputs = part(root, "inputs");
  const draw = (focus?: string) => {
    inputs.innerHTML = buttonsHtml(s);
    enable(root);
    root.querySelector("[data-part=whole]")!.innerHTML = muxSvg(s, true);
    root.querySelector("[data-part=lost]")!.innerHTML = muxSvg(s, false);
    part(root, "say-whole").innerHTML = sayWhole(s);
    part(root, "say-lost").innerHTML = sayHtml(s);
    if (focus) inputs.querySelector<HTMLElement>(`[data-in="${focus}"]`)!.focus();
  };
  inputs.addEventListener("click", (event) => {
    const name = (event.target as Element).closest<HTMLElement>("[data-in]")?.dataset.in as Input | undefined;
    if (!name) return;
    s = flip(s, name);
    draw(name);
  });
  draw();
  return {
    apply(state) {
      s = PATHS[state].reduce(flip, { ...START, seen: s.seen });
      draw();
    },
  };
});
