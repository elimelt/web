// The reader decides which waiting company asks next.

import { define, part } from "#lib/figure.ts";
import { NINE, ask, begin, waiting } from "../market.ts";
import { lightLines } from "../sides.ts";
import { AFTER_THREE, actions, sides, status } from "./render.ts";

define("match-ask", (root) => {
  let run = AFTER_THREE;
  let order = "012";
  let before = "";
  const draw = () => {
    const done = !waiting(run).length;
    part(root, "sides").innerHTML = sides(run);
    part(root, "actions").innerHTML = actions(run);
    part(root, "status").innerHTML = status(run, done && before !== "" && before !== order);
    if (done) before = order;
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("button");
    if (!b) return;
    if (b.dataset.pair) {
      const c = Number(b.dataset.pair[0]);
      run = ask(NINE, run, c);
      order += c;
    } else {
      run = begin(NINE);
      order = "";
    }
    draw();
    part(root, "actions").querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  });
  lightLines(root);
  draw();
  return {};
});
