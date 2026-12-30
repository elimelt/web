// Browser side: a press runs one thread until it sleeps or gives up the lock.

import { define, part } from "#lib/figure.ts";
import { THREADS, ending, play, run, start, type Move, type Thread, type Version } from "./model.ts";
import { codeHtml, itemsHtml, movesHtml, nowText, sayHtml, slotHtml } from "./render.ts";

define("scheduler-game", (root) => {
  let version = root.dataset.version as Version;
  let moves: Move[] = play(version, (root.dataset.moves ?? "").split(",").filter(Boolean) as Thread[]);
  const back = part<HTMLButtonElement>(root, "back");
  const again = part<HTMLButtonElement>(root, "again");
  const button = (w: Thread) => root.querySelector<HTMLButtonElement>(`[data-thread="${w}"]`)!;
  const now = () => moves.at(-1)?.after ?? start();

  const draw = () => {
    const s = now();
    const last = moves.at(-1);
    const over = ending(s, last) !== null;
    part(root, "code").innerHTML = codeHtml(version, s, last);
    for (const w of THREADS) {
      const b = button(w);
      // Not `disabled`, which would throw a keyboard reader's focus away.
      b.disabled = false;
      b.setAttribute("aria-disabled", String(over || s.t[w].state !== "ready"));
      b.querySelector(".sg-at")!.className = `sg-at sg-${s.t[w].state}`;
      b.querySelector(".sg-now")!.innerHTML = nowText(version, s, w);
      b.querySelector(".sg-items")!.innerHTML = itemsHtml(w, s, last);
    }
    part(root, "slot").innerHTML = slotHtml(s);
    part(root, "moves").innerHTML = movesHtml(version, moves);
    part(root, "say").innerHTML = sayHtml(version, moves);
    for (const b of [back, again]) {
      b.disabled = false;
      b.setAttribute("aria-disabled", String(!moves.length));
    }
  };

  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.getAttribute("aria-disabled") === "true") return;
    if (b === back) moves = moves.slice(0, -1);
    else if (b === again) moves = [];
    else moves = [...moves, run(version, now(), b.dataset.thread as Thread)];
    draw();
  });

  draw();
  return {
    /** "while", or "if:C1,P,C2,C1" for a version with moves already made. */
    apply(state) {
      const [v, who = ""] = state.split(":");
      version = v as Version;
      moves = play(version, who.split(",").filter(Boolean) as Thread[]);
      draw();
    },
  };
});
