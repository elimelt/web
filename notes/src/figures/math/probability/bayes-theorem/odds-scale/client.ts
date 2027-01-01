// Browser side: sliders set the rates, checkboxes say what has been seen.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { PIECES, SHOWN, START, type Piece, type Setup } from "./model.ts";
import { SLIDERS, view } from "./render.ts";

define("pb-odds-scale", (root) => {
  const input = (name: string) => part<HTMLInputElement>(root, name);
  const text = (name: string, s: string) => (part(root, name).textContent = s);

  const draw = () => {
    const setup = Object.fromEntries(SLIDERS.map(({ name }) => [name, Number(input(name).value) / 100])) as unknown as Setup;
    const v = view(setup, PIECES.map((p) => p.id).filter((id) => input(id).checked));
    for (const { name } of SLIDERS) {
      text(`${name}Text`, `${input(name).value}%`);
      input(name).setAttribute("aria-valuetext", `${input(name).value}%`);
    }
    part(root, "startDot").style.left = `${v.start}%`;
    text("startText", v.startText);
    for (const { id } of PIECES) {
      const r = v.rows[id];
      part(root, `${id}Row`).toggleAttribute("data-on", r.on);
      part(root, `${id}Row`).toggleAttribute("data-back", r.back);
      part(root, `${id}Bar`).style.cssText = `left:${r.left}%;width:${r.width}%`;
      part(root, `${id}Dot`).style.left = `${r.end}%`;
      text(`${id}Ratio`, r.ratio);
    }
    text("odds", v.odds);
    text("chance", v.chance);
  };
  const set = (setup: Setup, seen: Piece[]) => {
    for (const { name } of SLIDERS) input(name).value = `${Math.round(setup[name] * 100)}`;
    for (const { id } of PIECES) input(id).checked = seen.includes(id);
    draw();
  };

  enable(root);
  const soon = eachFrame(draw);
  for (const el of root.querySelectorAll("input")) el.addEventListener(el.type === "range" ? "input" : "change", soon);
  // A reload can bring back positions that aren't the drawn ones.
  set(START, SHOWN);
  return {
    /** Pieces and settings by name: "same1 other shared=0". What isn't named goes back to its first setting. */
    apply(state) {
      const words = state.split(" ");
      const setup = { ...START };
      for (const w of words) {
        const [k, x] = w.split("=");
        if (x) setup[k as keyof Setup] = Number(x) / 100;
      }
      set(setup, PIECES.map((p) => p.id).filter((id) => words.includes(id)));
    },
  };
});
