// Browser side: an invisible range input lies over the plot, so a finger, a
// mouse and the arrow keys all move the same cursor.

import { define, enable, part } from "#lib/figure.ts";
import { START, nearest, spoken, sum, waves } from "./render.ts";

define("rc-moment", (root) => {
  const input = part<HTMLInputElement>(root, "moment");
  let turn = START;
  const set = (wanted: number): void => {
    let next = nearest(wanted);
    // An arrow key must not get stuck on a moment that is skipped.
    if (next === turn) for (let t = wanted; next === turn && t >= 0 && t <= Number(input.max) && t !== turn; t += Math.sign(wanted - turn)) next = nearest(t);
    turn = next;
    input.value = String(turn);
    input.setAttribute("aria-valuetext", spoken(turn));
    part(root, "waves").innerHTML = waves(turn);
    part(root, "sum").innerHTML = sum(turn);
  };
  input.addEventListener("input", () => set(Number(input.value)));
  enable(root);
  return { apply: (what) => set(Number(what)) };
});
