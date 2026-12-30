// Browser side: a slider sets the next step, and buttons take it.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SIZES, parse, type State } from "./model.ts";
import { gone, rowsHtml, scoreHtml } from "./render.ts";

define("opt-valley", (root) => {
  let state: State = parse(root.dataset.start!);
  const size = part<HTMLInputElement>(root, "size");
  const button = (name: string) => part<HTMLButtonElement>(root, name);

  const draw = eachFrame(() => {
    const shown = String(state.next);
    size.value = String(SIZES.indexOf(state.next));
    size.setAttribute("aria-valuetext", shown);
    part(root, "shown").textContent = shown;
    part(root, "rows").innerHTML = rowsHtml(state);
    const score = scoreHtml(state);
    const line = part(root, "score");
    if (line.innerHTML !== score) line.innerHTML = score;
    // Not disabled, which would drop the keyboard's place.
    for (const name of ["once", "many"]) button(name).setAttribute("aria-disabled", String(gone(state)));
    for (const name of ["undo", "over"]) button(name).setAttribute("aria-disabled", String(!state.runs.length));
  });
  const take = (times: number) => {
    if (gone(state)) return;
    state.runs.push({ size: state.next, times });
    draw();
  };
  size.addEventListener("input", () => {
    state.next = SIZES[Number(size.value)];
    draw();
  });
  button("once").addEventListener("click", () => take(1));
  button("many").addEventListener("click", () => take(100));
  button("undo").addEventListener("click", () => {
    state.runs.pop();
    draw();
  });
  button("over").addEventListener("click", () => {
    state.runs = [];
    draw();
  });
  enable(root);
  return {
    apply(text) {
      state = parse(text);
      draw();
    },
  };
});
