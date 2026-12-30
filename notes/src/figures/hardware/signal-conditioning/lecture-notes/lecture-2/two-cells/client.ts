// Browser side: put a jumper in, take it out, turn cell 1 over.

import { define, eachFrame, part } from "#lib/figure.ts";
import { START, WIRINGS, change, type Jumper, type State } from "./model.ts";
import { label, says, schematic } from "./render.ts";

define("two-cells", (root) => {
  const drawing = part(root, "drawing");
  let state: State = START;
  let shorts: number[] = [];

  const draw = eachFrame(() => {
    const focused = document.activeElement?.closest("[data-do]");
    // A tap shouldn't leave a focus mark behind; a key press should.
    const focusVisible = !!focused?.matches(":focus-visible");
    const key = focused && drawing.contains(focused) ? focused.getAttribute("data-do") : null;
    drawing.innerHTML = schematic(state);
    part(root, "label").innerHTML = label(state);
    const line = part(root, "says");
    line.textContent = says(state, shorts);
    line.classList.toggle("tc-refused", shorts.length > 0);
    if (key) drawing.querySelector<SVGElement>(`[data-do="${key}"]`)?.focus({ preventScroll: true, focusVisible } as FocusOptions);
  });
  const act = (event: Event): void => {
    const what = (event.target as Element).closest("[data-do]")?.getAttribute("data-do");
    if (!what) return;
    ({ state, shorts } = change(state, what as Jumper | "turned"));
    draw();
  };

  drawing.addEventListener("click", act);
  drawing.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    act(event);
  });
  root.classList.add("tc-live");

  return {
    apply: (wiring) => {
      state = WIRINGS[wiring] ?? START;
      shorts = [];
      draw();
    },
    target: () => drawing,
  };
});
