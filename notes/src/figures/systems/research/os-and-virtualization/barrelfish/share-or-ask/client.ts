// The reader draws a guess, then sees the recorded lines.

import { define, enable, part } from "#lib/figure.ts";
import { clamp, CORES, TOP } from "./model.ts";
import { handleText, labels, lines, note, OPENING, type State, y } from "./render.ts";

define("share-or-ask", (root) => {
  const s: State = { ...OPENING, guess: [...OPENING.guess], shown: false };
  const plot = part(root, "plot");
  const ends = [part(root, "end0"), part(root, "end1")];
  const show = part<HTMLButtonElement>(root, "show");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="cores"]')];

  const draw = () => {
    part(root, "lines").innerHTML = lines(s);
    part(root, "words").innerHTML = labels(s);
    const text = note(s);
    if (part(root, "note").textContent !== text) part(root, "note").textContent = text;
    ends.forEach((el, i) => {
      el.style.top = `${y(s.guess[i])}%`;
      el.setAttribute("aria-valuenow", String(s.guess[i]));
      el.setAttribute("aria-valuetext", handleText(i, s.guess[i]));
    });
    root.toggleAttribute("data-guessing", !s.shown);
    show.textContent = s.shown ? "Guess again" : "Show what it cost";
    for (const r of radios) r.checked = Number(r.value) === s.cores;
  };
  const move = (i: number, cycles: number) => {
    s.guess[i] = clamp(cycles);
    s.moved = true;
    draw();
  };

  ends.forEach((el, i) => {
    let held = false;
    el.addEventListener("pointerdown", (e) => {
      held = true;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener("pointermove", (e) => {
      if (!held) return;
      const box = plot.getBoundingClientRect();
      move(i, (1 - (e.clientY - box.top) / box.height) * TOP);
    });
    for (const end of ["pointerup", "pointercancel"]) el.addEventListener(end, () => (held = false));
    el.addEventListener("keydown", (e) => {
      const to = { ArrowUp: s.guess[i] + 50, ArrowRight: s.guess[i] + 50, ArrowDown: s.guess[i] - 50, ArrowLeft: s.guess[i] - 50, PageUp: s.guess[i] + 500, PageDown: s.guess[i] - 500, Home: 0, End: TOP }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      move(i, to);
    });
  });
  show.addEventListener("click", () => {
    s.shown = !s.shown;
    draw();
  });
  for (const r of radios) {
    r.addEventListener("change", () => {
      s.cores = Number(r.value);
      draw();
    });
  }
  enable(root);
  root.setAttribute("data-live", "");
  draw();
  return {
    /** "4" shows the recorded lines for four cores. */
    apply(state) {
      if (!CORES.includes(Number(state))) return;
      s.cores = Number(state);
      s.shown = true;
      draw();
    },
  };
});
