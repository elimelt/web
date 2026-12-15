// Browser side of the trap-and-emulate figure: the strategy buttons rerun the
// sequence under another strategy from the start, Step and Back move one
// instruction, Reset returns to the state before the first instruction.

import { enableControls, lookup } from "../../shared/dom";
import { run, SEQUENCE, STRATEGY_INFO, strategyKey, type Strategy } from "./model";
import { isHole, panel, rows, say, SETUP } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.te");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  let strategy: Strategy = strategyKey(figure.dataset.preset);
  let states = run(strategy);
  let at = states.length - 1;

  const draw = () => {
    const s = states[at];
    for (const b of part("strats").querySelectorAll<HTMLButtonElement>("button[data-strategy]")) {
      b.setAttribute("aria-pressed", String(b.dataset.strategy === strategy));
    }
    part("title").textContent = `${STRATEGY_INFO[strategy].label}.`;
    part("setup").textContent = SETUP[strategy];
    part("rows").innerHTML = rows(strategy, states, at);
    part("panel").innerHTML = panel(strategy, s);
    part("say").textContent = say(s);
    part("say").dataset.hole = String(isHole(s));
    button("reset").disabled = at === 0;
    button("back").disabled = at === 0;
    button("step").disabled = at >= SEQUENCE.length;
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    if (b.dataset.strategy) {
      strategy = strategyKey(b.dataset.strategy);
      states = run(strategy);
      at = 0;
    } else if (b.name === "step") at = Math.min(SEQUENCE.length, at + 1);
    else if (b.name === "back") at = Math.max(0, at - 1);
    else if (b.name === "reset") at = 0;
    else return;
    draw();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
