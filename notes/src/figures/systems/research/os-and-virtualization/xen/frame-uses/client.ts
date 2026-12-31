// Browser side: each menu and button is one move against the model.

import { define, part } from "#lib/figure.ts";
import { CHECKS, VALUES, attack, begin, turn, won } from "./game.ts";
import type { Check, Game, Move } from "./game.ts";
import { framesHtml, noteHtml, rulesHtml, stepsHtml } from "./render.ts";

define("xen-frame-uses", (root) => {
  let game: Game = attack("writable");
  const again = part<HTMLButtonElement>(root, "again");

  const draw = () => {
    const held = root.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const key = held?.dataset.key;
    const rule = held?.getAttribute("name") === "fu-off" ? (held as HTMLInputElement).value : null;
    part(root, "rules").innerHTML = rulesHtml(game);
    part(root, "frames").innerHTML = framesHtml(game);
    part(root, "note").innerHTML = noteHtml(game);
    const steps = part<HTMLOListElement>(root, "steps");
    steps.innerHTML = stepsHtml(game);
    steps.start = Math.max(1, game.steps.length - steps.children.length + 1);
    for (const el of root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>("input, select, button")) el.disabled = "shut" in el.dataset;
    // The controls were drawn anew: give the keyboard its place back.
    const now = key ? root.querySelector<HTMLButtonElement>(`[data-key="${key}"]`) : rule ? root.querySelector<HTMLInputElement>(`input[value="${rule}"]`) : null;
    if (now) (now.disabled ? again : now).focus({ preventScroll: true });
  };
  const move = (m: Move) => {
    game = turn(game, m);
    draw();
  };

  root.addEventListener("change", (event) => {
    const el = event.target as HTMLInputElement | HTMLSelectElement;
    if (el.name === "fu-off") {
      game = el.value === "none" ? begin(null) : attack(el.value as Check);
      draw();
    } else if (el.dataset.key) {
      move({ do: "write", frame: Number(el.dataset.key[1]), word: Number(el.dataset.key[2]), entry: VALUES[Number(el.value)] });
    }
  });
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b === again) {
      game = begin(game.off);
      draw();
    } else if (!won(game.all)) {
      move({ do: b.value as "register" | "unregister", frame: Number(b.dataset.frame) });
    }
  });
  draw();
  return {
    // "writable" plays the attack that works without that check; "none" switches all four on.
    apply: (state) => {
      game = CHECKS.includes(state as Check) ? attack(state as Check) : begin(null);
      draw();
    },
    target: () => part(root, "frames"),
  };
});
