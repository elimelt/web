// Browser side: press a clip, then one in another batch, and they change places.

import { define, enable, part } from "#lib/figure.ts";
import { arrival, sorted, swap } from "./model.ts";
import { batchesHtml, scoreHtml } from "./render.ts";

define("pad-batches", (root) => {
  const list = part(root, "batches");
  let batches = arrival();
  let held: number | null = null;

  const draw = (focus?: number) => {
    list.innerHTML = batchesHtml(batches, held);
    part(root, "score").innerHTML = scoreHtml(batches);
    enable(list);
    if (focus !== undefined) list.querySelector<HTMLElement>(`[data-clip="${focus}"]`)?.focus();
  };

  list.addEventListener("click", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-clip]");
    if (!el) return;
    const clip = Number(el.dataset.clip);
    if (held === null) held = clip;
    else {
      if (held !== clip) batches = swap(batches, held, clip);
      held = null;
    }
    draw(clip);
  });
  draw();
  return {
    apply(state) {
      batches = state === "sorted" ? sorted() : arrival();
      held = null;
      draw();
    },
  };
});
