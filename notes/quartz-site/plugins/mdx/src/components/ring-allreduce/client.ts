// Browser side of the ring AllReduce stepper: Back, Next and Reset move
// through the precomputed states; the algorithm and worker buttons rebuild
// them.

import { enableControls, lookup } from "../../shared/dom";
import { algoKey, nKey, run, type Algo } from "./model";
import { grid, measuredLine, meters, moves, phase } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ar");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  let algo: Algo = algoKey(figure.dataset.algo);
  let n = nKey(figure.dataset.n);
  let steps = run(algo, n);
  let i = 0;

  const draw = () => {
    const st = steps[i];
    part("phase").textContent = phase(algo, n, steps, i);
    const g = part("grid");
    g.style.setProperty("--ar-n", String(n));
    g.innerHTML = grid(n, st);
    part("moves").innerHTML = moves(st, n);
    part("meters").innerHTML = meters(algo, n, st);
    part("measured").innerHTML = measuredLine(algo, n);
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[name^='algo-']")) b.setAttribute("aria-pressed", String(b.name === `algo-${algo}`));
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[name^='n-']")) b.setAttribute("aria-pressed", String(b.name === `n-${n}`));
    button("back").disabled = i === 0;
    button("next").disabled = i === steps.length - 1;
    button("reset").disabled = i === 0;
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "next" && i < steps.length - 1) i++;
    else if (b.name === "back" && i > 0) i--;
    else if (b.name === "reset") i = 0;
    else if (b.name.startsWith("algo-")) {
      algo = algoKey(b.name.slice(5));
      steps = run(algo, n);
      i = 0;
    } else if (b.name.startsWith("n-")) {
      n = nKey(b.name.slice(2));
      steps = run(algo, n);
      i = 0;
    } else return;
    draw();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
