// Browser side: every button adds an event. While copies circle a loop, a
// clock moves them on one switch at a time.

import { define, enable, part } from "#lib/figure.ts";
import { hop, tell } from "./model.ts";
import { act, drawing, logHtml, play } from "./render.ts";

const TICK = 420;

define("switching-log", (root) => {
  const start = root.dataset.start!;
  let lan = play(start);
  let clock = 0;

  const draw = () => {
    part(root, "drawing").innerHTML = drawing(lan);
    part(root, "log").innerHTML = logHtml(lan);
    const here = lan.at.C[0];
    for (const b of root.querySelectorAll<HTMLButtonElement>("[data-act]")) {
      const a = b.dataset.act!;
      if (a[1] === "@") b.setAttribute("aria-pressed", String(a[2] === here));
      if (a === "in" || a === "out") b.setAttribute("aria-pressed", String(lan.spare === (a === "in")));
      if (a === "wait") b.disabled = lan.copies.length > 0;
    }
    if (lan.copies.length && !clock) clock = window.setInterval(tick, TICK);
    if (!lan.copies.length && clock) clock = (clearInterval(clock), 0);
  };
  const tick = () => {
    if (!root.isConnected || document.hidden) return;
    hop(lan);
    draw();
  };
  // Read out once per event, not at every hop of a storm.
  const say = () => {
    const { what, said } = tell(lan.log.at(-1)!);
    part(root, "say").textContent = `${what}. ${said}`;
  };

  enable(root);
  draw();
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("[data-act]");
    if (!b || b.disabled) return;
    if (b.dataset.act === "again") lan = play(start);
    else act(lan, b.dataset.act!);
    draw();
    say();
  });
  return {
    /** A script of events from power-on, such as "A>C C>A C@1 A>C". */
    apply(script) {
      lan = play(script);
      draw();
      say();
    },
    target: () => part(root, "drawing"),
  };
});
