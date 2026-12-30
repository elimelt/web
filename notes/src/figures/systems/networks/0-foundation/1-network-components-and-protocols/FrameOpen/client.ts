import { define, part } from "#lib/figure.ts";
import { FRAMES } from "../frames.ts";
import { hand, parse, settle, type Id, type State } from "./model.ts";
import { START, body, layersOf, said } from "./render.ts";

define("frame-open", (root) => {
  let s: State = parse(START, FRAMES);

  const draw = () => {
    part(root, "body").innerHTML = body(s);
    part(root, "said").textContent = said(s);
    for (const b of root.querySelectorAll<HTMLButtonElement>(".fo-pick button")) b.setAttribute("aria-pressed", String(Number(b.dataset.frame) === s.frame));
  };

  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    const { frame, id } = b.dataset;
    const inBody = part(root, "body").contains(b);
    if (frame) s = parse(`${Number(frame) + 1} all`, FRAMES);
    else if (b.dataset.step !== undefined) s = { frame: s.frame, open: 1 };
    else {
      const layers = layersOf(s);
      const ok = hand(layers, FRAMES[s.frame], s.open - 1, id as Id).ok;
      s = ok ? { frame: s.frame, open: settle(layers, s.open + 1) } : { ...s, wrong: id as Id };
    }
    draw();
    // The buttons were drawn anew: keep the keyboard where it was.
    if (inBody) (root.querySelector<HTMLElement>(s.wrong ? `[data-id="${s.wrong}"]` : ".fo-who button") ?? root.querySelector<HTMLElement>('.fo-pick [aria-pressed="true"]'))?.focus({ preventScroll: true });
  });

  return {
    apply(state) {
      s = parse(state, FRAMES);
      draw();
    },
  };
});
