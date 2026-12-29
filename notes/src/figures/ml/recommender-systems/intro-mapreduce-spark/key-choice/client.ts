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
    /** A key's name, or "all-5" to tick every book of session 4 with the pair key. */
    apply(state) {
      SESSIONS.forEach((s, i) => (sessions[i] = [...s]));
      if (state === "all-5") sessions[3] = sessions[3].map(() => true);
      kind = state === "all-5" ? "pair" : (state as Key);
      draw();
    },
  };
});
