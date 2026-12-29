import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SHAPES, movingSvg, phiText, replay, scoreHtml } from "./render.ts";

define("timeout-chase", (root) => {
  const phi = part<HTMLInputElement>(root, "phi");
  const floor = part<HTMLInputElement>(root, "floor");
  const draw = eachFrame(() => {
    const state = { phi: Number(phi.value), floor: floor.checked };
    const r = replay(state);
    for (const s of SHAPES) part(root, `moving-${s.name}`).innerHTML = movingSvg(s, r);
    part(root, "score").innerHTML = scoreHtml(state, r);
    part(root, "phi-now").textContent = phi.value;
    phi.setAttribute("aria-valuetext", phiText(state.phi));
  });
  enable(root);
  phi.addEventListener("input", draw);
  floor.addEventListener("change", draw);
  draw();
  return {
    /** "8" or "8 floor". */
    apply(state) {
      phi.value = state.split(" ")[0];
      floor.checked = state.endsWith("floor");
      draw();
    },
  };
});
