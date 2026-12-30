// Browser side: drag a measurement or choose a weight, and the forward and
// backward pass are computed again.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { FEATURES, OPENING, edgeIds, read, toCm, withInput } from "./model.ts";
import { cm, readout, stage } from "./render.ts";

define("nn-two-ends", (root) => {
  let state = read(OPENING);
  const box = part(root, "stage");
  const inputs = FEATURES.map((_, i) => part<HTMLInputElement>(root, `in${i}`));
  const ids = edgeIds();

  const draw = eachFrame(() => {
    const focused = box.contains(document.activeElement);
    box.innerHTML = stage(state, true);
    if (focused) box.querySelector<SVGElement>('.te-hit[tabindex="0"]')?.focus();
    part(root, "readout").innerHTML = readout(state);
    inputs.forEach((input, i) => {
      input.value = toCm(state.P, i).toFixed(1);
      part(root, `cm${i}`).textContent = `${cm(state.P, i)} cm`;
    });
  });
  inputs.forEach((input, i) =>
    input.addEventListener("input", () => {
      state = { ...state, P: withInput(state.P, i, Number(input.value)) };
      draw();
    }),
  );
  const choose = (edge: string) => {
    state = { ...state, edge };
    draw();
  };
  box.addEventListener("click", (event) => {
    const id = (event.target as Element).closest<SVGElement>(".te-hit")?.dataset.edge;
    if (id) choose(id);
  });
  box.addEventListener("keydown", (event) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    choose(ids[(ids.indexOf(state.edge) + by + ids.length) % ids.length]);
  });
  enable(root);
  draw();
  return {
    apply: (words) => {
      state = read(words);
      draw();
    },
  };
});
