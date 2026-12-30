// Browser side: two sliders, the epsilon of each answer and how many were given.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { START, view, type View } from "./render.ts";

define("pb-evidence-fan", (root) => {
  const eps = part<HTMLInputElement>(root, "eps");
  const k = part<HTMLInputElement>(root, "k");
  const say = (name: string, text: string) => (part(root, name).textContent = text);

  const draw = () => {
    const v = view(Number(eps.value), Number(k.value));
    for (const name of ["yes", "no", "yesMiddle", "noMiddle", "sum", "million"] as (keyof View)[]) root.querySelector(`[data-part="${name}"]`)!.setAttribute("d", v[name]);
    part(root, "at").style.left = `${v.at}%`;
    for (const name of ["halfFactor", "mostFactor", "allFactor", "half", "most", "all", "guess"] as (keyof View)[]) say(name, v[name]);
    say("epsText", Number(eps.value).toFixed(2));
    say("kText", k.value);
    say("kAgain", k.value);
    eps.setAttribute("aria-valuetext", `epsilon ${Number(eps.value).toFixed(2)}`);
    k.setAttribute("aria-valuetext", `${k.value} answers`);
  };
  const set = (e: number, n: number) => {
    eps.value = `${e}`;
    k.value = `${n}`;
    draw();
  };

  enable(root);
  const soon = eachFrame(draw);
  eps.addEventListener("input", soon);
  k.addEventListener("input", soon);
  set(START.eps, START.k);
  return {
    /** "0.1 100": epsilon, then the number of answers. */
    apply(state) {
      const [e, n] = state.split(" ").map(Number);
      set(e, n);
    },
  };
});
