// Browser side: a press puts a server into a group or takes it out.

import { define, enable, part } from "#lib/figure.ts";
import { LABELS, rowsHtml, verdictHtml } from "./render.ts";
import type { Labels } from "./render.ts";

define("raft-majorities", (root) => {
  const sets = { a: [0, 1, 2], b: [0, 1, 2, 3, 4] };
  let labels = LABELS;
  const draw = () => {
    part(root, "rows").innerHTML = rowsHtml(sets.a, sets.b, labels);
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
    /** "123/12345": the members of both lists, optionally followed by what to call them, "S1’s list/S2’s list". */
    apply(state) {
      const [, members, names] = state.match(/^(\S+)\s*(.*)$/)!;
      labels = names ? (names.split("/") as Labels) : LABELS;
      const [a, b] = members.split("/").map((x) => [...x].map((c) => Number(c) - 1));
      Object.assign(sets, { a, b });
      draw();
    },
  };
});
