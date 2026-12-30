// Resolves one blocking pair at a time; the strip below keeps every pairing seen.

import { define, part } from "#lib/figure.ts";
import { LOOP, finish, matching } from "../market.ts";
import { lightLines } from "../sides.ts";
import { actions, cycle, sides, status, step, strip, walk } from "./render.ts";

define("match-settle", (root) => {
  let w = cycle();
  const show = (m: number[], text: string) => {
    part(root, "sides").innerHTML = sides(m);
    part(root, "actions").innerHTML = actions(m);
    part(root, "status").innerHTML = text;
  };
  const draw = () => {
    show(w.seen[w.at], status(w));
    part(root, "strip").innerHTML = strip(w);
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("button");
    if (!b) return;
    if (b.dataset.at) {
      w = { ...w, at: Number(b.dataset.at), again: false, moved: null };
      draw();
      root.querySelector<HTMLElement>("[aria-current]")?.focus();
    } else if (b.dataset.pair) {
      w = step(w, [Number(b.dataset.pair[0]), Number(b.dataset.pair[1])]);
      draw();
      part(root, "actions").querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    }
  });
  lightLines(root);
  draw();
  return {
    /** "start": pairing 1 alone. "favorites": every company with its first choice, which is stable. */
    apply(state) {
      if (state === "start") {
        w = walk();
        return draw();
      }
      w = { ...w, at: -1, again: false, moved: null };
      show(matching(finish(LOOP)), "Every company has its first choice, so there is no blocking pair.");
      part(root, "strip").innerHTML = strip(w);
    },
  };
});
