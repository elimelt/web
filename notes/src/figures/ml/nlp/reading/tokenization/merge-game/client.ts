// Browser side: a press between two symbols joins that pair everywhere.

import { define, part } from "#lib/figure.ts";
import { JOINS, WORDS, clean, fewest, greedy, pairs, play, type Pair } from "./model.ts";
import { boardHtml, joinsHtml, totalHtml, verdict } from "./render.ts";

define("bpe-merge-game", (root) => {
  const board = part(root, "you");
  const field = part<HTMLInputElement>(root, "words");
  const undo = part<HTMLButtonElement>(root, "undo");
  let words = clean(WORDS);
  let bpe = greedy(words);
  let best = fewest(words);
  let chosen: Pair[] = [];

  const draw = () => {
    const you = play(words, chosen);
    board.innerHTML = boardHtml(you, chosen.length < JOINS);
    part(root, "your-joins").innerHTML = joinsHtml(you, true);
    part(root, "your-total").innerHTML = totalHtml(you);
    part(root, "bpe").innerHTML = boardHtml(bpe, false);
    part(root, "bpe-joins").innerHTML = joinsHtml(bpe, false);
    part(root, "bpe-total").innerHTML = totalHtml(bpe);
    part(root, "verdict").textContent = pairs(play(words, []).text).length ? verdict(you, bpe, best) : "";
    undo.disabled = !chosen.length;
    part(root, "hint").textContent = chosen.length < JOINS && board.querySelector(".mg-seam") ? "press between two symbols" : "";
  };
  const use = (raw: string) => {
    words = clean(raw);
    bpe = greedy(words);
    best = fewest(words);
    chosen = [];
  };

  /** Shows every place a press would join. */
  const point = (pair?: string) => {
    for (const seam of board.querySelectorAll<HTMLElement>(".mg-seam")) {
      const on = seam.dataset.pair === pair;
      seam.classList.toggle("mg-on", on);
    }
  };
  const seamOf = (event: Event) => (event.target as Element).closest<HTMLElement>(".mg-seam");

  board.addEventListener("click", (event) => {
    const seam = seamOf(event);
    if (!seam) return;
    chosen = [...chosen, seam.dataset.pair!.split(" ") as Pair];
    const at = [...board.querySelectorAll(".mg-seam")].indexOf(seam);
    draw();
    // Keep the keyboard where it was.
    const seams = board.querySelectorAll<HTMLElement>(".mg-seam");
    (seams[Math.min(at, seams.length - 1)] ?? undo).focus({ preventScroll: true });
    point();
  });
  board.addEventListener("pointerover", (event) => point(seamOf(event)?.dataset.pair));
  board.addEventListener("pointerleave", () => point());
  board.addEventListener("focusin", (event) => {
    if ((event.target as Element).matches(":focus-visible")) point(seamOf(event)?.dataset.pair);
  });
  board.addEventListener("focusout", () => point());
  undo.addEventListener("click", () => {
    chosen = chosen.slice(0, -1);
    draw();
    if (undo.disabled) field.focus({ preventScroll: true });
  });
  field.addEventListener("input", () => {
    use(field.value);
    draw();
  });

  field.disabled = false;
  draw();
  return {
    /** "r e, s i, e s" on the opening words. */
    apply(state) {
      field.value = WORDS;
      use(WORDS);
      chosen = state.split(",").filter(Boolean).map((p) => p.trim().split(" ") as Pair);
      draw();
    },
  };
});
