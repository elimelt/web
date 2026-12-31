// Browser side: letters come from the keyboard or from the keys drawn below
// the sentence. The counts are also handed to the code figure further down.

import { define, part } from "#lib/figure.ts";
import { guess, next, over, reveal, score, start, type Game } from "./model.ts";
import { SENTENCES, lineHtml, opening, scoreHtml } from "./render.ts";

const name = (k: string) => (k === " " ? "space" : k);

define("guessing-game", (root) => {
  const line = part(root, "line"), say = part(root, "say"), keys = part(root, "keys");
  const after = part(root, "after"), more = part<HTMLButtonElement>(root, "next");
  let g: Game = opening();

  const draw = (message: string) => {
    const done = over(g, SENTENCES), last = g.sentence + 1 === SENTENCES.length;
    line.innerHTML = lineHtml(g);
    part(root, "score").innerHTML = scoreHtml(g);
    say.textContent = message;
    keys.hidden = done;
    after.hidden = !done;
    more.textContent = last ? "Guess the first sentence" : "Guess the next sentence";
    for (const b of keys.querySelectorAll<HTMLButtonElement>("button")) b.disabled = g.tried.includes(b.dataset.key!);
    document.dispatchEvent(new CustomEvent("guess-counts", { detail: score(g, SENTENCES).yours }));
  };

  const take = (letter: string) => {
    const [after, outcome] = guess(g, SENTENCES, letter);
    if (outcome === "ignored") return;
    g = after;
    if (outcome === "wrong") return draw(`Not ${name(letter)}.`);
    const n = g.counts[g.sentence].at(-1)!;
    draw(`${name(letter)}, ${n === 1 ? "first guess" : `${n} guesses`}.`);
    if (over(g, SENTENCES)) more.focus({ preventScroll: true });
  };

  // Space would press a focused button or scroll the page; here it is a letter.
  const typed = (event: KeyboardEvent): string | null => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.target === more || over(g, SENTENCES)) return null;
    const k = event.key.toLowerCase();
    return /^[a-z ]$/.test(k) ? k : null;
  };
  root.addEventListener("keydown", (event) => {
    const k = typed(event);
    if (k === null) return;
    event.preventDefault();
    if (!event.repeat) take(k);
  });
  root.addEventListener("keyup", (event) => {
    if (event.key === " " && event.target !== more) event.preventDefault();
  });
  keys.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-key]");
    if (!b) return;
    take(b.dataset.key!);
    // A disabled key would lose the focus, and with it the keyboard.
    if (!over(g, SENTENCES)) line.focus({ preventScroll: true });
  });
  more.addEventListener("click", () => {
    g = next(g, SENTENCES);
    draw("");
    line.focus({ preventScroll: true });
  });

  return {
    /** "show": the rest of the sentence, without counting it as guessed. "guess": the first sentence, hidden. */
    apply(state) {
      if (state === "guess") {
        g = start();
        draw("");
      }
      if (state === "show" && !over(g, SENTENCES)) {
        g = reveal(g, SENTENCES);
        draw("");
      }
    },
  };
});
