import { define, enable, part } from "#lib/figure.ts";
import { OPENING, takenHtml, verdictHtml, type State } from "./render.ts";

define("first-stack", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const returns = part<HTMLInputElement>(root, "returns");
  const taken = [...root.querySelectorAll('[data-part="taken"]')];
  let s: State = { ...OPENING };

  const draw = () => {
    for (const r of radios) r.checked = Number(r.value) === (r.name === "fs-f" ? s.f : s.sp);
    returns.checked = s.returns;
    takenHtml(s).forEach((text, i) => (taken[i].textContent = text));
    part(root, "verdict").innerHTML = verdictHtml(s);
  };
  for (const r of radios) r.addEventListener("change", () => ((s = { ...s, [r.name === "fs-f" ? "f" : "sp"]: Number(r.value) }), draw()));
  returns.addEventListener("change", () => ((s.returns = returns.checked), draw()));
  enable(root);
  draw();
  return {
    // "2 8" or "2 8 returns"
    apply(state) {
      const [f, sp, end] = state.split(" ");
      s = { f: Number(f), sp: Number(sp), returns: end === "returns" };
      draw();
    },
  };
});
