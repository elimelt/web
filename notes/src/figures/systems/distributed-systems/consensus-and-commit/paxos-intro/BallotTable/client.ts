// Browser side: each tap is a move, and the table is redrawn from the moves.

import { define, part } from "#lib/figure.ts";
import { GOALS, parse, play, replay, type Table } from "./model.ts";
import { goalsHtml, gridHtml, sayHtml } from "./render.ts";

define("paxos-table", (root) => {
  const start = parse(root.dataset.start ?? "");
  const ballots = Number(root.dataset.ballots);
  const wipe = "wipe" in root.dataset;
  const grid = part(root, "grid");
  const undo = part<HTMLButtonElement>(root, "undo");
  const clear = part<HTMLButtonElement>(root, "clear");
  const goals = root.querySelector<HTMLElement>('[data-part="goals"]');
  const met = new Set<string>();
  let t: Table = replay(start, ballots);

  const draw = () => {
    const held = (document.activeElement as HTMLElement | null)?.dataset?.move;
    const inside = held !== undefined && grid.contains(document.activeElement);
    grid.innerHTML = gridHtml(t, wipe);
    for (const b of grid.querySelectorAll("button")) b.disabled = false;
    part(root, "say").innerHTML = sayHtml(t);
    undo.disabled = !t.moves.length;
    clear.disabled = t.moves.join() === start.join();
    for (const g of GOALS) if (g.met(t)) met.add(g.id);
    if (goals) goals.innerHTML = goalsHtml(met);
    // Keep the keyboard where it was: the same cell, else its row, else Undo.
    if (inside) (grid.querySelector<HTMLElement>(`[data-move="${held}"]`) ?? grid.querySelector<HTMLElement>(`[data-move^="${held[0]}"]`) ?? undo).focus();
  };
  const set = (next: Table) => {
    if (next === t) return;
    t = next;
    draw();
  };

  grid.addEventListener("click", (event) => {
    const move = (event.target as Element).closest<HTMLElement>("[data-move]")?.dataset.move;
    if (move) set(play(t, move));
  });
  undo.addEventListener("click", () => set(replay(t.moves.slice(0, -1), ballots)));
  clear.addEventListener("click", () => set(replay(start, ballots)));
  draw();
  return { apply: (state) => set(replay(parse(state), ballots)) };
});
