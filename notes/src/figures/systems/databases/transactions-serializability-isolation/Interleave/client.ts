import { define, enable, part } from "#lib/figure.ts";
import { swap } from "./model.ts";
import { OPENING, endHtml, stepsHtml, triedHtml } from "./render.ts";

define("tx-interleave", (root) => {
  const steps = part(root, "steps");
  const tried = new Set([OPENING]);
  let order = OPENING;

  const draw = (focus?: string) => {
    // Remember where each step stood, so that the two that change places can be seen to move.
    const was = new Map([...steps.children].map((el) => [(el as HTMLElement).dataset.key, el.getBoundingClientRect().top]));
    steps.innerHTML = stepsHtml(order);
    enable(steps);
    part(root, "end").innerHTML = endHtml(order);
    part(root, "tried").innerHTML = triedHtml(tried);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      for (const el of steps.children as HTMLCollectionOf<HTMLElement>) {
        const by = (was.get(el.dataset.key) ?? 0) - el.getBoundingClientRect().top;
        if (Math.abs(by) > 1) el.animate?.([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: 180, easing: "ease-out" });
      }
    if (focus) steps.querySelector<HTMLElement>(`[data-at="${focus}"]`)?.focus({ preventScroll: true });
  };

  enable(root);
  steps.addEventListener("click", (event) => {
    const at = (event.target as Element).closest<HTMLElement>("[data-at]")?.dataset.at;
    if (at === undefined) return;
    order = swap(order, Number(at));
    tried.add(order);
    draw(at);
  });
  return {
    apply(to) {
      order = to;
      tried.add(order);
      draw();
    },
  };
});
