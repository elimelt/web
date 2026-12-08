// Browser side of the ASMD stepper: the sliders choose x and y and restart the
// run at cycle 0; the buttons move through the precomputed trace.

import { enableControls, lookup } from "../../shared/dom";
import { designOf, SPECS, trace } from "./model";
import { chart, explain, panel } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.asm");
  if (!figure) return () => {};
  const { part, input, output, button } = lookup(figure);
  const spec = SPECS[designOf(figure.dataset.design)];
  let x = Number(figure.dataset.x);
  let y = Number(figure.dataset.y);
  let t = trace(spec.design, x, y);
  let i = 0;

  const draw = () => {
    part("chart").innerHTML = chart(spec, t[i]);
    part("panel").innerHTML = panel(spec, t, i);
    part("explain").textContent = explain(spec, t, i, x, y);
    button("reset").disabled = i === 0;
    button("back").disabled = i === 0;
    button("step").disabled = i === t.length - 1;
    button("end").disabled = i === t.length - 1;
  };

  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement;
    if (el.name !== "x" && el.name !== "y") return;
    const v = Number(el.value);
    if (el.name === "x") x = v;
    else y = v;
    output(el.name).value = String(v);
    el.setAttribute("aria-valuetext", `${el.name} = ${v}`);
    t = trace(spec.design, x, y);
    i = 0;
    draw();
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.name === "reset") i = 0;
    else if (b.name === "back") i = Math.max(0, i - 1);
    else if (b.name === "step") i = Math.min(t.length - 1, i + 1);
    else if (b.name === "end") i = t.length - 1;
    else return;
    draw();
  };

  figure.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  input("x");
  input("y");
  draw();
  return () => {
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
  };
}
