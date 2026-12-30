// Browser side: how many commits, how many digits, and which batch of commits.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { BATCHES, SIZE, type State } from "./model.ts";
import { START, view } from "./render.ts";

define("pb-pair-stairs", (root) => {
  const state: State = { ...START };
  const n = part<HTMLInputElement>(root, "n");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="digits"]')];
  const put = (name: string, text: string) => {
    part(root, name).textContent = text;
  };

  const draw = () => {
    const v = view(state);
    for (const name of ["taken", "here", "later", "curve"] as const) part(root, name).setAttribute("d", v[name]);
    for (const name of ["commits", "pairs", "average", "found", "chance", "none"] as const) put(name, v[name]);
    root.dataset.digits = `${state.digits}`;
    const at = part(root, "at");
    at.style.left = `${v.at}%`;
    at.style.bottom = `${v.height}%`;
    part(root, "dots").innerHTML = v.dots;
    const first = part(root, "first");
    if (first.innerHTML !== v.first) first.innerHTML = v.first;
    n.value = `${state.n}`;
    n.setAttribute("aria-valuetext", `${v.commits}, ${v.pairs}`);
    for (const r of radios) r.checked = Number(r.value) === state.digits;
  };
  const soon = eachFrame(draw);

  enable(root);
  n.addEventListener("input", () => {
    state.n = Number(n.value);
    soon();
  });
  for (const r of radios)
    r.addEventListener("change", () => {
      state.digits = Number(r.value);
      soon();
    });
  part(root, "next").addEventListener("click", () => {
    state.batch = (state.batch + 1) % BATCHES.length;
    soon();
  });
  // A reload can bring back a slider or radio position that isn't the drawn one.
  draw();
  return {
    /** "40 2": commits, then digits. */
    apply(text) {
      const [commits, digits] = text.split(" ").map(Number);
      state.n = Math.min(SIZE, commits);
      state.digits = digits;
      draw();
    },
  };
});
