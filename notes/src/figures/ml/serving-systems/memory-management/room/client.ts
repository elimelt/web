// Browser side: the slider and the three choices pick one of the recorded states.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { PROMISES, stateOf } from "./model.ts";
import { count } from "#lib/format.ts";
import { back, describe, pictureSvg, promised, used } from "./render.ts";

define("kv-room", (root) => {
  const slider = part<HTMLInputElement>(root, "step");
  const choices = [...root.querySelectorAll<HTMLInputElement>("[name=how]")];
  const picture = part(root, "picture");
  const draw = eachFrame(() => {
    const how = choices.find((c) => c.checked)!.value;
    const promise = PROMISES[Number(slider.value)];
    const s = stateOf(how === "same" ? promise : how);
    root.classList.toggle("rm-unpromised", how !== "same");
    root.classList.toggle("rm-in-blocks", how === "blocks");
    part<HTMLOutputElement>(root, "promise").value = promised(promise);
    slider.setAttribute("aria-valuetext", promised(promise));
    part(root, "running").textContent = `${s.running}`;
    part(root, "used").textContent = used(s);
    part(root, "back").textContent = back(s);
    part(root, "again").textContent = count(s.again);
    picture.innerHTML = pictureSvg(s);
    picture.setAttribute("aria-label", describe(s));
  });
  const choose = (value: string) => {
    for (const c of choices) c.checked = c.value === value;
  };
  enable(root);
  slider.addEventListener("input", () => {
    choose("same");
    draw();
  });
  for (const c of choices) c.addEventListener("change", draw);
  draw();
  return {
    /** A promise in tokens, "exact" or "blocks". */
    apply(state) {
      const at = PROMISES.indexOf(state);
      choose(at < 0 ? state : "same");
      if (at >= 0) slider.value = `${at}`;
      draw();
    },
  };
});
