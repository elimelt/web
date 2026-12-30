// Browser side: how many counts the attacker gets, and how the noise is set.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { count } from "#lib/format.ts";
import { COUNTS, attack, type Mode, type Result } from "./model.ts";
import { START, words } from "./render.ts";

define("pb-office-attack", (root) => {
  const slider = part<HTMLInputElement>(root, "asked");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="mode"]')];
  const dots = [...root.querySelectorAll<HTMLElement>(".oa-dots i")];
  const known = new Map<string, Result>();

  const draw = () => {
    const mode = radios.find((r) => r.checked)!.value as Mode;
    const asked = COUNTS[Number(slider.value)];
    const key = `${mode} ${asked}`;
    const r = known.get(key) ?? attack(asked, mode);
    known.set(key, r);
    dots.forEach((dot, i) => dot.classList.toggle("is-named", r.named[i]));
    const w = words(r, asked);
    for (const name of ["found", "wrong", "off"] as const) part(root, name).textContent = w[name];
    part(root, "askedText").textContent = count(asked);
    slider.setAttribute("aria-valuetext", count(asked));
  };
  const set = (mode: Mode, asked: number) => {
    for (const r of radios) r.checked = r.value === mode;
    slider.value = `${COUNTS.indexOf(asked)}`;
    draw();
  };

  enable(root);
  slider.addEventListener("input", eachFrame(draw));
  for (const r of radios) r.addEventListener("change", draw);
  set(START.mode, COUNTS[START.index]);
  return {
    /** "all 500": how the noise is set, then the number of counts. */
    apply(state) {
      const [mode, asked] = state.split(" ");
      set(mode as Mode, Number(asked));
    },
  };
});
