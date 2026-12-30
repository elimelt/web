// Browser side: the slider moves the moment C's frame is ready, the buttons
// change the rule both senders follow.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { tell, type Scene } from "./model.ts";
import { CHOICE, FIRST, plot, readyText, strip } from "./render.ts";

define("radio-exchange", (root) => {
  const scene = root.dataset.scene as Scene;
  let { rules, ready } = FIRST[scene];
  const slider = part<HTMLInputElement>(root, "ready");
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[name="rule"]')];

  const draw = () => {
    const said = tell(rules, ready);
    const box = part(root, "plot");
    box.innerHTML = plot(rules, ready);
    box.setAttribute("aria-label", said.text);
    part<HTMLOutputElement>(root, "at").value = readyText(ready);
    slider.setAttribute("aria-valuetext", readyText(ready));
    const say = part(root, "say");
    if (say.textContent !== said.text) say.textContent = said.text;
    say.classList.toggle("rx-bad", !said.good);
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(Object.entries(CHOICE[scene][i][1]).every(([k, v]) => rules[k as "ask"] === v))));
  };
  const soon = eachFrame(draw);
  const set = (i: number) => {
    rules = { ...rules, ...CHOICE[scene][i][1] };
    part(root, "cost").innerHTML = strip(rules);
  };

  enable(root);
  slider.value = String(ready);
  buttons.forEach((b, i) => b.addEventListener("click", () => (set(i), draw())));
  slider.addEventListener("input", () => {
    ready = Number(slider.value);
    soon();
  });
  draw();
  return {
    /** The rule's number, then when C's frame is ready: "0 120". */
    apply(state) {
      const [i, t] = state.split(" ").map(Number);
      set(i);
      ready = t;
      slider.value = String(t);
      draw();
    },
    target: () => part(root, "plot"),
  };
});
