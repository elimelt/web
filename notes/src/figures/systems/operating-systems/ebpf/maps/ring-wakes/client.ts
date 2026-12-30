import { define, enable, part } from "#lib/figure.ts";
import { next, run, scene } from "./model.ts";
import { buttonHtml, callText, labelOf, SHOWN, START, stretchesHtml, sumHtml } from "./render.ts";

define("maps-ring-wakes", (root) => {
  let flags = [...START];
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-i]")];
  const draw = (at = 0) => {
    const sent = scene(flags.join(""));
    const o = run(sent);
    buttons.forEach((b, i) => {
      b.innerHTML = buttonHtml(sent[i], i);
      b.dataset.flag = sent[i].flag;
      b.setAttribute("aria-label", labelOf(sent[i], i));
    });
    part(root, "reads").innerHTML = stretchesHtml(o);
    part(root, "sum").innerHTML = sumHtml(o);
    part(root, "call").textContent = callText(sent[at]);
  };
  enable(root);
  draw(SHOWN);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("button");
    if (!b) return;
    const i = Number(b.dataset.i ?? 0);
    if (b.dataset.all) flags = flags.map(() => b.dataset.all!);
    else flags[i] = next(scene(flags.join(""))[i].flag);
    draw(i);
  });
  root.addEventListener("focusin", (event) => {
    const i = (event.target as HTMLElement).dataset.i;
    if (i) part(root, "call").textContent = callText(scene(flags.join(""))[Number(i)]);
  });
  return {
    /** Twelve flags: 0, n for quiet, f for force. */
    apply(state) {
      flags = [...state];
      // Show the call of the record that differs from the others.
      draw(Math.max(0, flags.findIndex((a) => flags.filter((b) => a === b).length === 1)));
    },
  };
});
