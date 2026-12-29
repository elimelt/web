// Browser side: a press puts a server into a group or takes it out.

import { define, enable, part } from "#lib/figure.ts";
import { rowsHtml, verdictHtml } from "./render.ts";

define("raft-majorities", (root) => {
  const sets = { a: [0, 1, 2], b: [0, 1, 2, 3, 4] };
  const draw = () => {
    part(root, "rows").innerHTML = rowsHtml(sets.a, sets.b);
    part(root, "verdict").innerHTML = verdictHtml(sets.a, sets.b);
    enable(root);
  };
  root.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!button) return;
    const group = button.dataset.group as "a" | "b";
    const server = Number(button.dataset.server);
    const set = sets[group];
    const next = set.includes(server) ? set.filter((x) => x !== server) : [...set, server].sort();
    // A group of nobody has no majority.
    if (next.length) sets[group] = next;
    draw();
    root.querySelector<HTMLElement>(`[data-group="${group}"][data-server="${server}"]`)?.focus();
  });
  enable(root);
  return {
    /** "123/12345": the members of both groups. */
    apply(state) {
      const [a, b] = state.split("/").map((x) => [...x].map((c) => Number(c) - 1));
      Object.assign(sets, { a, b });
      draw();
    },
  };
});
