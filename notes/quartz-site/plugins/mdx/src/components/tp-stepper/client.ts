// Browser side of the tensor-parallel MLP stepper: the rank buttons and the
// sequence-parallelism box rebuild the run, Back and Next move through it.

import { enableControls, lookup } from "../../shared/dom";
import { steps } from "./model";
import { body, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.tps");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const { part, button, input, output } = lookup(figure);
  const sp = input("sp");

  const draw = () => {
    const n = steps(s.t, s.sp).length;
    s.step = Math.min(s.step, n - 1);
    part("body").innerHTML = body(s);
    output("pos").textContent = `${s.step + 1} / ${n}`;
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[name^='t-']")) b.setAttribute("aria-pressed", String(b.name === `t-${s.t}`));
    button("back").disabled = s.step === 0;
    button("next").disabled = s.step === n - 1;
    sp.disabled = s.t === 1;
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    const n = steps(s.t, s.sp).length;
    if (b.name === "next" && s.step < n - 1) s.step++;
    else if (b.name === "back" && s.step > 0) s.step--;
    else if (b.name.startsWith("t-")) {
      s.t = Number(b.name.slice(2)) as State["t"];
      if (s.t === 1) s.sp = sp.checked = false;
      s.step = 0;
    } else return;
    draw();
  };
  const onChange = () => {
    s.sp = sp.checked && s.t > 1;
    s.step = 0;
    draw();
  };

  figure.addEventListener("click", onClick);
  sp.addEventListener("change", onChange);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    sp.removeEventListener("change", onChange);
  };
}
