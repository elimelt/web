// Browser side: a click places a knight on a free cell or takes one away.

import { define, enable, part } from "#lib/figure.ts";
import { BEST, attackers } from "./model.ts";
import { OPENING, boardSvg, noteHtml, pairsHtml, type View } from "./render.ts";

define("knight-board", (root) => {
  const board = part(root, "board");
  const pairs = part<HTMLInputElement>(root, "pairs");
  let view: View = OPENING;

  const draw = () => {
    const held = document.activeElement?.getAttribute("data-cell");
    const mine = board.contains(document.activeElement);
    board.innerHTML = boardSvg(view, true);
    part(root, "note").innerHTML = noteHtml(view);
    part(root, "count").innerHTML = pairsHtml(view);
    pairs.checked = view.pairs;
    if (mine && held) board.querySelector<SVGElement>(`[data-cell="${held}"]`)?.focus();
  };
  const act = (event: Event) => {
    const el = (event.target as Element).closest<SVGElement>("[data-cell]");
    if (!el) return;
    event.preventDefault();
    const c = Number(el.dataset.cell);
    const { knights } = view;
    if (knights.includes(c)) view = { ...view, knights: knights.filter((k) => k !== c), refused: null };
    else if (attackers(knights, c).length) view = { ...view, refused: c };
    else view = { ...view, knights: [...knights, c], refused: null };
    draw();
  };

  enable(root);
  draw();
  board.addEventListener("click", act);
  board.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") act(event);
  });
  pairs.addEventListener("change", () => {
    view = { ...view, pairs: pairs.checked };
    draw();
  });
  part(root, "clear").addEventListener("click", () => {
    view = { ...view, knights: [], refused: null };
    draw();
  });
  return {
    apply(state) {
      if (state === "pairs") view = { ...view, pairs: true, refused: null };
      if (state === "best") view = { knights: BEST, pairs: true, refused: null };
      draw();
    },
  };
});
