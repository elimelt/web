import { define, part } from "#lib/figure.ts";
import { NAMES, START, turn, type Name, type State } from "./model.ts";
import { ledger, sketch } from "./render.ts";

define("turn-arrows", (root) => {
  let state: State = START;
  const set = (next: State, focus?: Name): void => {
    state = next;
    part(root, "sketch").innerHTML = sketch(state);
    part(root, "ledger").innerHTML = ledger(state);
    if (focus) root.querySelector<SVGGElement>(`[data-turn="${focus}"]`)?.focus();
  };
  const hit = (event: Event): Name | undefined => (event.target as Element).closest<SVGGElement>("[data-turn]")?.dataset.turn as Name | undefined;

  root.addEventListener("click", (event) => {
    const n = hit(event);
    if (n) set(turn(state, n), n);
  });
  root.addEventListener("keydown", (event) => {
    const n = hit(event);
    if (!n || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    set(turn(state, n), n);
  });
  root.classList.add("live");
  // "start", or the arrows to have turned from there: "2", "13".
  return { apply: (what) => set(NAMES.filter((n) => what.includes(n)).reduce(turn, START)) };
});
