// The reader decides which unmatched company proposes next.

import { define, part } from "#lib/figure.ts";
import { NINE, ask, begin, finish, waiting } from "../market.ts";
import { lightLines } from "../sides.ts";
import { AFTER_THREE, actions, sides, status } from "./render.ts";

define("match-ask", (root) => {
  let run = finish(NINE);
  let order = "";
  let before = "";
  // The order in which finish() lets the companies propose.
  for (let r = begin(NINE); waiting(r).length; r = ask(NINE, r, waiting(r)[0])) order += waiting(r)[0];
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
  return {
    /** "three": after three proposals, with two companies unmatched. */
    apply() {
      run = AFTER_THREE;
      order = "012";
      draw();
    },
  };
});
