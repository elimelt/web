import { define, enable, part } from "#lib/figure.ts";
import { bodyHtml, START } from "./render.ts";

define("batch-lost", (root) => {
  let { step, lost } = START;
  const inputs = [...root.querySelectorAll<HTMLInputElement>("input")];
  for (const i of inputs) {
    i.dataset.set = i.name;
    i.name = `${root.id}-${i.name}`;
  }
  const draw = () => {
    for (const i of inputs) i.checked = Number(i.value) === (i.dataset.set === "step" ? step : lost);
    part(root, "body").innerHTML = bodyHtml(step, lost);
  };
  root.addEventListener("change", (event) => {
    const { dataset, value } = event.target as HTMLInputElement;
    if (dataset.set === "step") step = Number(value);
    else lost = Number(value);
    draw();
  });
  enable(root);
  draw();
  return {
    apply(state) {
      step = Number(state);
      draw();
    },
  };
});
