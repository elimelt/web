// Browser side: each puzzle is searched again when its choice changes.

import { define, enable, part } from "#lib/figure.ts";
import { PUZZLES } from "./model.ts";
import { answerHtml, gridSvg } from "./view.ts";

define("vertex-marks", (root) => {
  let last: Element | null = null;
  const draw = (id: string) => {
    const p = PUZZLES.find((q) => q.id === id)!;
    const choice = Number(root.querySelector<HTMLInputElement>(`input[name="${id}"]:checked`)!.value);
    part(root, `${id}-svg`).innerHTML = gridSvg(p, choice);
    part(root, `${id}-answer`).innerHTML = answerHtml(p, choice);
  };
  root.addEventListener("change", (event) => draw((event.target as HTMLInputElement).name));
  enable(root);
  // A reload may bring back an earlier choice.
  for (const p of PUZZLES) draw(p.id);
  return {
    /** "walls 1": the second choice of that puzzle. */
    apply(state) {
      const [id, choice] = state.split(" ");
      root.querySelector<HTMLInputElement>(`input[name="${id}"][value="${choice}"]`)!.checked = true;
      last = part(root, `${id}-row`);
      draw(id);
    },
    target: () => last,
  };
});
