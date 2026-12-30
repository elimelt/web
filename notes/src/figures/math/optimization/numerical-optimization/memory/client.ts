// Browser side: two sliders, and the errors they lead to.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { OPENING, parse, type State } from "./model.ts";
import { chart, scoreHtml } from "./render.ts";

define("opt-memory", (root) => {
  let state: State = { ...OPENING };
  const size = part<HTMLInputElement>(root, "size"), keep = part<HTMLInputElement>(root, "keep");

  const draw = eachFrame(() => {
    for (const [input, value, stops] of [[size, state.size, 1000], [keep, state.keep, 100]] as const) {
      input.value = String(Math.round(value * stops));
      input.setAttribute("aria-valuetext", String(value));
      part(root, `${input.name}-shown`).textContent = String(value);
    }
    part(root, "chart").innerHTML = chart(state);
    const score = scoreHtml(state), line = part(root, "score");
    if (line.innerHTML !== score) line.innerHTML = score;
  });
  const read = () => {
    state = { size: Number(size.value) / 1000, keep: Number(keep.value) / 100 };
    draw();
  };
  size.addEventListener("input", read);
  keep.addEventListener("input", read);
  enable(root);
  return {
    apply(text) {
      state = parse(text);
      draw();
    },
  };
});
