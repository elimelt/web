import { define, enable, part } from "#lib/figure.ts";
import { ALL, START, press, type State } from "./model.ts";
import { cut, isFull, isPriced, label, sentence, texts } from "./render.ts";

define("lp-flow-prices", (root) => {
  let state: State = START;
  const pipes = [...root.querySelectorAll<SVGElement>("[data-pipe]")];

  const undo = part<HTMLButtonElement>(root, "undo");

  const draw = () => {
    pipes.forEach((el, i) => {
      el.classList.toggle("lf-full", isFull(state, i));
      el.classList.toggle("lf-priced", isPriced(state, i));
      el.setAttribute("aria-pressed", String(state.wide === i));
      el.setAttribute("aria-label", label(state, i));
      el.querySelector("[data-text]")!.innerHTML = texts(state, i);
    });
    part(root, "cut").innerHTML = cut(state);
    part(root, "say").innerHTML = sentence(state);
    undo.hidden = state.wide < 0;
  };
  const widen = (event: Event) => {
    const el = (event.target as Element).closest<SVGElement>("[data-pipe]");
    if (!el) return;
    event.preventDefault();
    state = press(state, Number(el.dataset.pipe));
    draw();
  };
  enable(root);
  undo.addEventListener("click", () => {
    const pipe = pipes[state.wide];
    state = { ...state, wide: -1 };
    draw();
    pipe?.focus();
  });
  root.addEventListener("click", widen);
  root.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") widen(event);
  });
  return {
    /** "all" shows the two priced pipes and the cut; a number widens that pipe. */
    apply(what) {
      state = what === "all" ? ALL : press({ ...state, wide: -1 }, Number(what));
      draw();
    },
  };
});
