import { define, enable, part } from "../../../../../../lib/figure.ts";
import { PHONES, START, play, type Phone, type Step } from "./model.ts";
import { bodyHtml, copiesHtml, full } from "./render.ts";

define("bird-count", (root) => {
  let steps: Step[] = [...START];
  const draw = () => {
    const w = play(steps);
    const at = (document.activeElement as HTMLElement | null)?.dataset?.deliver;
    part(root, "body").innerHTML = bodyHtml(w);
    part(root, "copies").innerHTML = copiesHtml(w);
    enable(root);
    for (const p of PHONES) root.querySelector<HTMLButtonElement>(`[data-saw="${p}"]`)!.disabled = full(w, p);
    if (at) root.querySelector<HTMLElement>(`[data-deliver="${at}"]`)?.focus();
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset.saw) steps.push({ saw: b.dataset.saw as Phone });
    else if (b.dataset.send) steps.push({ send: b.dataset.send as Phone });
    else if (b.dataset.deliver) steps.push({ deliver: Number(b.dataset.deliver) });
    else steps = [];
    draw();
  });
  draw();
  return {
    /** The opening messages, and then Iris's first copy once more. */
    apply() {
      steps = [...START, { deliver: 0 }];
      draw();
    },
  };
});
