// Browser side: the buttons' moves, and the search for the next move to an error.

import { define, part } from "#lib/figure.ts";
import { OPENS, SETS, type SetName } from "./choices.ts";
import { attack, moves, play, start, type Move, type State } from "./model.ts";
import { pictureHtml, verdictHtml } from "./render.ts";

define("arq-game", (root) => {
  const set = root.dataset.set as SetName;
  const choices = SETS[set];
  let { at } = OPENS[set];
  let past: State[] = [];
  let state = start(choices[at].config);

  const buttons = (name: string) => [...root.querySelectorAll<HTMLButtonElement>(`button[name="${name}"]`)];
  /** Disabling the pressed button would drop the keyboard's place on the page. */
  const usable = (b: HTMLButtonElement, on: boolean) => {
    b.disabled = false;
    b.setAttribute("aria-disabled", String(!on));
  };
  const off = (b: HTMLButtonElement) => b.getAttribute("aria-disabled") === "true";

  const draw = () => {
    const choice = choices[at];
    const picture = pictureHtml(state, choice.config);
    for (const [name, html] of Object.entries(picture)) part(root, name).innerHTML = html;
    part(root, "verdict").innerHTML = verdictHtml(state, choice);
    const can = moves(state, choice.config);
    for (const b of buttons("move")) usable(b, can.includes(b.value as Move));
    for (const b of buttons("hint")) usable(b, !choice.states && !!attack(state, choice.config).path?.length);
    for (const b of [...buttons("undo"), ...buttons("over")]) usable(b, past.length > 0);
    for (const b of buttons("choice")) {
      b.disabled = false;
      b.setAttribute("aria-pressed", String(Number(b.value) === at));
    }
    for (const b of buttons("windows")) {
      b.disabled = false;
      b.setAttribute("aria-pressed", String(b.value === choice.label));
    }
    root.classList.toggle("ag-over", !!state.broken);
  };
  const make = (move: Move) => {
    past.push(state);
    state = play(state, move, choices[at].config);
    draw();
  };
  const choose = (i: number) => {
    at = i;
    past = [];
    state = start(choices[at].config);
    draw();
  };

  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || off(b)) return;
    if (b.name === "move") make(b.value as Move);
    else if (b.name === "hint") {
      const next = attack(state, choices[at].config).path?.[0];
      if (next) make(next);
    }
    else if (b.name === "undo") {
      state = past.pop()!;
      draw();
    } else if (b.name === "over") {
      state = past[0];
      past = [];
      draw();
    } else if (b.name === "choice") choose(Number(b.value));
    else if (b.name === "windows") choose(choices.findIndex((c) => c.label === b.value));
  });

  OPENS[set].line.forEach(make);
  return {
    // "1" picks a choice, "4,1" a pair of windows; ": frame, timer" after it makes moves.
    apply: (what) => {
      const [which, line] = what.split(":");
      choose(choices.findIndex((c, i) => c.label === which || String(i) === which));
      for (const move of (line ?? "").split(",").map((m) => m.trim()).filter(Boolean)) make(move as Move);
    },
  };
});
