import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { MOST } from "./model.ts";
import { draw, rest, result } from "./render.ts";

define("gpu-registers", (root) => {
  const slider = part<HTMLInputElement>(root, "slider");
  const show = () => {
    const regs = Number(slider.value);
    part(root, "regs").textContent = String(regs);
    part(root, "file").innerHTML = draw(regs);
    part(root, "result").innerHTML = result(regs);
    part(root, "rest").textContent = rest(regs);
  };
  const set = (regs: number) => {
    slider.value = String(Math.max(1, Math.min(MOST, regs)));
    show();
  };
  enable(root);
  slider.addEventListener("input", eachFrame(show));
  part(root, "less").addEventListener("click", () => set(Number(slider.value) - 1));
  part(root, "more").addEventListener("click", () => set(Number(slider.value) + 1));
  return { apply: (state) => set(Number(state)) };
});
