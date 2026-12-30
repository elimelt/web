// Browser side: a press between two symbols joins that pair everywhere.

import { define, part } from "#lib/figure.ts";
import { FIRST, JOINS, WORDS, clean, fewest, greedy, play, type Pair } from "./model.ts";
import { boardHtml, joinsHtml, over, totalHtml } from "./render.ts";

define("bpe-merge-game", (root) => {
  const board = part(root, "chosen");
  const field = part<HTMLInputElement>(root, "words");
  const undo = part<HTMLButtonElement>(root, "undo");
  let words = clean(WORDS);
  let best = fewest(words);
  let chosen: Pair[] = [...FIRST];

  const draw = () => {
    const made = play(words, chosen);
    const done = over(made);
    // The other board shows as many merges as this one.
    const bpe = greedy(words, done ? JOINS : chosen.length);
    board.innerHTML = boardHtml(made, !done);
    part(root, "chosen-joins").innerHTML = joinsHtml(made);
    part(root, "chosen-total").innerHTML = totalHtml(made, best);
    part(root, "bpe").innerHTML = boardHtml(bpe, false);
    part(root, "bpe-joins").innerHTML = joinsHtml(bpe);
    part(root, "bpe-total").innerHTML = totalHtml(bpe);
    undo.disabled = !chosen.length;
    part(root, "hint").textContent = done ? "" : "press between two symbols to merge them";
    part(root, "turn").textContent = done ? "" : "after as many merges";
  };
  const use = (raw: string) => {
    words = clean(raw);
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
