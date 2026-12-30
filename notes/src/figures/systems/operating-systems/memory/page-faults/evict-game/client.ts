import { define, part } from "#lib/figure.ts";
import { REFS, lru, opt, play, replay } from "./model.ts";
import { askHtml, boardHtml, framesHtml } from "./render.ts";

define("evict-game", (root) => {
  const peek = part<HTMLInputElement>(root, "peek");
  const frames = part(root, "frames");
  const again = part(root, "again");
  let victims: string[] = [];

  const draw = () => {
    const s = replay(victims);
    frames.innerHTML = framesHtml(s);
    part(root, "ask").innerHTML = askHtml(s);
    part(root, "board").innerHTML = boardHtml(s, peek.checked);
    return s;
  };
  frames.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("[data-frame]");
    if (!b) return;
    victims.push(replay(victims).frames[Number(b.dataset.frame)]);
    const done = draw().at === REFS.length;
    (done ? again : frames.querySelector<HTMLElement>(`[data-frame="${b.dataset.frame}"]`))?.focus();
  });
  again.addEventListener("click", () => {
    victims = [];
    draw();
  });
  peek.addEventListener("change", draw);
  part(root, "play").hidden = false;
  part(root, "tools").hidden = false;
  draw();
  return {
    /** "lru" and "opt" play a whole game that way; "peek" starts one with the future in view. */
    apply(state) {
      peek.checked = state === "peek";
      victims = state === "peek" ? [] : play(state === "lru" ? lru : opt()).marks.flatMap((m) => m.victim ?? []);
      draw();
    },
  };
});
