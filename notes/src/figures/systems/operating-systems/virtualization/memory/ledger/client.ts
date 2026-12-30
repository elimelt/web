// The reader draws the orange line. A pointer draws freely; a handle, dragged or
// moved with the arrow keys, sets one whole step of the story.

import { define, enable, part } from "#lib/figure.ts";
import { END, TOP, flat, level, middle, stroke, valueAt } from "./model.ts";
import { guessPath, phases, resultHtml, top } from "./render.ts";

define("guest-ledger", (root) => {
  const { steps, levels, known } = JSON.parse(root.dataset.run!);
  const run = { steps, levels, host: [], guest: [] };
  const area = part(root, "area");
  const knobs = [...root.querySelectorAll<HTMLElement>(".lg-knob")];
  const spans = phases(run);
  let guess = flat(steps.take[0], known);
  let shown = false;
  let held: { knob: number; t: number; v: number } | null = null;

  const draw = () => {
    root.querySelector('[data-part="guess"]')!.setAttribute("d", guessPath(guess));
    knobs.forEach((el, k) => {
      const v = valueAt(guess, middle(spans[k]));
      el.style.top = top(v);
      el.setAttribute("aria-valuenow", String(v));
      el.setAttribute("aria-valuetext", `${v} MiB`);
    });
    if (shown) part(root, "result").innerHTML = resultHtml(guess, run);
  };
  const place = (event: PointerEvent) => {
    const box = area.getBoundingClientRect();
    return { t: ((event.clientX - box.left) / box.width) * END, v: (1 - (event.clientY - box.top) / box.height) * TOP };
  };

  area.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    const at = place(event);
    const knob = knobs.indexOf((event.target as Element).closest<HTMLElement>(".lg-knob")!);
    if (knob < 0 && at.t < steps.take[0]) return;
    event.preventDefault();
    if (knob >= 0) knobs[knob].focus();
    held = { knob, ...at };
    area.setPointerCapture(event.pointerId);
  });
  area.addEventListener("pointermove", (event) => {
    if (!held) return;
    const at = place(event);
    guess = held.knob >= 0 ? level(guess, spans, held.knob, at.v) : stroke(guess, held.t, held.v, at.t, at.v);
    held = { knob: held.knob, ...at };
    draw();
  });
  for (const type of ["pointerup", "pointercancel"] as const) area.addEventListener(type, () => (held = null));

  part(root, "knobs").addEventListener("keydown", (event) => {
    const k = knobs.indexOf(event.target as HTMLElement);
    if (k < 0) return;
    const now = valueAt(guess, middle(spans[k]));
    const next = { ArrowUp: now + 25, ArrowRight: now + 25, ArrowDown: now - 25, ArrowLeft: now - 25, PageUp: now + 100, PageDown: now - 100, Home: 0, End: TOP }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    guess = level(guess, spans, k, next);
    draw();
  });

  const show = () => {
    shown = true;
    root.dataset.state = "shown";
    part(root, "ask").hidden = true;
    draw();
  };
  part(root, "show").addEventListener("click", show);
  enable(root);
  root.dataset.state = "guess";
  draw();
  return { apply: show, target: () => area };
});
