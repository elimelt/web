// Browser side: press a frame to use it or give it back, drag to do several.

import { define, enable, part } from "#lib/figure.ts";
import { blocks, FRAMES, giveBack, start } from "./model.ts";
import { boardHtml, sumHtml, takenHtml, trailHtml } from "./render.ts";

define("frame-board", (root) => {
  const board = part(root, "board");
  const trail = part(root, "trail");
  let free = start();
  let focus = 0;
  let painting: boolean | null = null;

  const button = (i: number) => board.querySelector<HTMLElement>(`[data-frame="${i}"]`);
  const draw = (keep = false) => {
    board.innerHTML = boardHtml(free, true, focus);
    part(root, "sum").innerHTML = sumHtml(free);
    if (keep) button(focus)?.focus({ preventScroll: true });
  };
  const set = (i: number, to: boolean, keep = true) => {
    if (free[i] === to) return;
    if (to) trail.innerHTML = trailHtml(i, giveBack(free, i));
    else trail.innerHTML = takenHtml(i, blocks(free).find((b) => b.at <= i && i < b.at + (1 << b.order))!.order);
    free = free.map((f, k) => (k === i ? to : f));
    focus = i;
    draw(keep);
  };
  const frameAt = (event: PointerEvent): number | null => {
    const el = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-frame]");
    return el && board.contains(el) ? Number(el.dataset.frame) : null;
  };

  enable(root);
  draw();
  board.addEventListener("pointerdown", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-frame]");
    if (!el || event.button) return;
    event.preventDefault();
    const i = Number(el.dataset.frame);
    painting = !free[i];
    set(i, painting);
  });
  // The buttons are drawn anew at every change, so the window follows the drag.
  addEventListener("pointermove", (event) => {
    if (painting === null) return;
    const i = frameAt(event);
    if (i !== null) set(i, painting);
  });
  for (const type of ["pointerup", "pointercancel"]) addEventListener(type, () => (painting = null));
  board.addEventListener("keydown", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-frame]");
    if (!el) return;
    const i = Number(el.dataset.frame);
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      set(i, !free[i]);
      return;
    }
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: FRAMES - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    focus = Math.max(0, Math.min(FRAMES - 1, to));
    draw(true);
  });

  return {
    /** "start", or the frames in use ("1,17") with ">n" for one that then comes back. */
    apply(state) {
      const [used, back] = state.split(">");
      const list = used === "start" ? start().flatMap((f, i) => (f ? [] : [i])) : used.split(",").filter(Boolean).map(Number);
      free = Array.from({ length: FRAMES }, (_, i) => !list.includes(i));
      trail.innerHTML = "";
      if (back) set(Number(back), true, false);
      draw();
    },
  };
});
