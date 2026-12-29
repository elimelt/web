// Browser side: a key to choose and books to tick; both run the shuffle again.

import { define, enable, part } from "#lib/figure.ts";
import { SESSIONS, type Key } from "./model.ts";
import { START, groupsHtml, verdictHtml } from "./render.ts";

define("key-choice", (root) => {
  const sessions = SESSIONS.map((s) => [...s]);
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  const boxes = [...root.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
  let kind: Key = START;
  const draw = () => {
    for (const r of radios) r.checked = r.value === kind;
    for (const b of boxes) b.checked = sessions[Number(b.dataset.s)][Number(b.dataset.b)];
    part(root, "machines").innerHTML = groupsHtml(kind, sessions);
    part(root, "verdict").innerHTML = verdictHtml(kind, sessions);
  };
  enable(root);
  draw(); // a reload can bring back old ticks
  root.addEventListener("change", (event) => {
    const el = event.target as HTMLInputElement;
    if (el.type === "radio") kind = el.value as Key;
    else sessions[Number(el.dataset.s)][Number(el.dataset.b)] = el.checked;
    draw();
  });
  return {
    /** What map sends, by its name in KEYS, for the sessions as they were. */
    apply(state) {
      SESSIONS.forEach((s, i) => (sessions[i] = [...s]));
      kind = state as Key;
      draw();
    },
    /** The groups; on a phone the whole figure is taller than the screen. */
    target: () => part(root, "machines"),
  };
});
