// Browser side: the letters are switches, and the recorded results follow.
import { define, enable, part } from "#lib/figure.ts";
import { parse, sorted, type State } from "./model.ts";
import { owner, rows, status } from "./render.ts";

define("ns-puzzle", (root) => {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-letter]")];
  let state: State = parse(root.dataset.start ?? "Ur");
  const draw = () => {
    for (const b of buttons) {
      const l = b.dataset.letter!;
      const on = l === "U" ? state.user : state.letters.includes(l);
      b.setAttribute("aria-pressed", String(on));
      b.querySelector("[data-whose]")!.textContent = l === "U" ? (on ? "yours" : "the host’s") : owner(state, l);
    }
    part(root, "line").innerHTML = status(state);
    part(root, "rows").innerHTML = rows(state);
  };
  for (const b of buttons)
    b.addEventListener("click", () => {
      const l = b.dataset.letter!;
      if (l === "U") state = { ...state, user: !state.user };
      else state = { ...state, letters: state.letters.includes(l) ? state.letters.replace(l, "") : sorted(state.letters + l) };
      draw();
    });
  enable(root);
  return { apply: (to) => { state = parse(to); draw(); } };
});
