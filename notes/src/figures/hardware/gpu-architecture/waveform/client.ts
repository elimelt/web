import { define, enable, part } from "#lib/figure.ts";
import { draw, result } from "./render.ts";

define("gpu-waveform", (root) => {
  const picked = (name: string) => Number(root.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)!.value);
  const show = () => {
    const [b, warps] = [picked("wf-b"), picked("wf-w")];
    part(root, "drawing").innerHTML = draw(b, warps);
    part(root, "now").textContent = `R${b}`;
    part(root, "result").innerHTML = result(b, warps);
  };
  enable(root);
  root.addEventListener("change", show);
  return {
    /** "R5 8": the middle source, then the number of warps. */
    apply(state) {
      const [b, warps] = state.replace("R", "").split(" ");
      root.querySelector<HTMLInputElement>(`input[name="wf-b"][value="${b}"]`)!.checked = true;
      root.querySelector<HTMLInputElement>(`input[name="wf-w"][value="${warps}"]`)!.checked = true;
      show();
    },
  };
});
