// Browser side: send loads to the bank, or change the size of the array.
import { define, enable, part } from "#lib/figure.ts";
import { bank, send } from "./model.ts";
import { field, sizeName, start, words } from "./render.ts";

const BATCH = 4096;
const FRAMES = 48;

define("rows-in-array", (root) => {
  const size = part<HTMLInputElement>(root, "size");
  let b = start();
  let running = 0;

  const draw = () => {
    part(root, "field").innerHTML = field(b);
    part(root, "words").innerHTML = words(b);
  };
  const go = () => {
    cancelAnimationFrame(running);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      send(b, BATCH);
      draw();
      return;
    }
    const goal = b.loads + BATCH;
    const step = () => {
      send(b, Math.min(Math.ceil(BATCH / FRAMES), goal - b.loads));
      draw();
      if (b.loads < goal) running = requestAnimationFrame(step);
    };
    step();
  };
  const resize = (to: number) => {
    cancelAnimationFrame(running);
    size.value = String(to);
    size.setAttribute("aria-valuetext", sizeName(to));
    b = bank(to);
    send(b, 1000);
    draw();
  };
  part(root, "send").addEventListener("click", go);
  size.addEventListener("input", () => resize(size.valueAsNumber));
  enable(root);
  return { apply: (state) => resize(Number(state)) };
});
