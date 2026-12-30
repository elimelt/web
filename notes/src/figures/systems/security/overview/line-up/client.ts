// Browser side: a case, the answers so far, and the repairs.

import { define, enable, part } from "#lib/figure.ts";
import { type Case, CASES, type Command, SUSPECTS, type Suspect, another, ask, fix, open, started } from "./model.ts";
import { boardHtml, logHtml, verdictHtml } from "./render.ts";

define("sec-line-up", (root) => {
  let state: Case = started();
  const log = part(root, "log");
  const board = part(root, "board");

  const draw = () => {
    // The board is drawn anew, so give the focus back to the button that had it.
    const had = board.contains(document.activeElement) ? (document.activeElement as HTMLButtonElement).value : "";
    log.innerHTML = logHtml(state);
    log.scrollTop = log.scrollHeight;
    part(root, "verdict").innerHTML = verdictHtml(state);
    board.innerHTML = boardHtml(state, true);
    if (had) board.querySelector<HTMLButtonElement>(`button[value="${had}"]`)?.focus({ preventScroll: true });
  };
  const start = (which: string) => {
    state = open(which === "new" ? another(Math.random) : CASES[Number(which)]);
    for (const b of root.querySelectorAll<HTMLButtonElement>('button[name="case"]')) b.setAttribute("aria-pressed", String(b.value === which));
  };
  const step = (what: string) => {
    state = (SUSPECTS as string[]).includes(what) ? fix(state, what as Suspect) : ask(state, what as Command);
  };

  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.name === "case") start(b.value);
    else step(b.value);
    draw();
  });
  enable(root);
  draw();

  return {
    // "0:stat_f,status,mode" opens a case and takes these steps in it.
    apply(words) {
      const [which, steps] = words.split(":");
      start(which);
      for (const s of steps ? steps.split(",") : []) step(s);
      draw();
    },
  };
});
