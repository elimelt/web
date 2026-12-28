// Browser side: parts are dragged with a pointer or moved with arrow keys;
// the prompts are served again in the new order at every change.

import { define, enable, part } from "../../lib/figure.ts";
import { PARTS, least, move, serve } from "./model.ts";
import { barsHtml, partsHtml, placeLabel, scoreHtml } from "./render.ts";

define("prompt-order", (root) => {
  const list = part(root, "parts");
  const trim = part<HTMLInputElement>(root, "trim");
  const best = { false: least(false), true: least(true) };
  let order = PARTS.map((p) => p.id);
  let dragging: string | null = null;

  const draw = (focus?: string) => {
    // Move the same elements, so a drag or focus on one carries on.
    order.forEach((id, i) => {
      const el = list.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
      if (list.children[i] !== el) list.insertBefore(el, list.children[i]);
      el.classList.toggle("po-held", id === dragging);
      if (id !== "message") el.setAttribute("aria-label", placeLabel(order, i));
    });
    const o = serve(order, trim.checked);
    part(root, "bars").innerHTML = barsHtml(o);
    part(root, "score").innerHTML = scoreHtml(o, best[`${trim.checked}`], trim.checked);
    if (focus) {
      list.querySelector<HTMLElement>(`[data-id="${focus}"]`)?.focus();
      point(focus);
    }
  };
  const last = () => order.length - 2; // the message keeps the final place
  const item = (event: Event) => (event.target as Element).closest<HTMLElement>("[data-id][role]");

  /** Dims every piece but the pointed-at part's, so its place in the bars shows. */
  const point = (id?: string) => {
    for (const el of root.querySelectorAll<HTMLElement>("[data-part-id]")) el.classList.toggle("po-dim", !!id && el.dataset.partId !== id);
  };

  const onDown = (event: PointerEvent) => {
    const el = item(event);
    if (!el || event.button) return;
    event.preventDefault();
    dragging = el.dataset.id!;
    list.setPointerCapture(event.pointerId);
    draw(dragging);
  };
  const onMove = (event: PointerEvent) => {
    if (!dragging) return;
    // The place whose box holds the pointer; boxes wrap onto several lines.
    const boxes = [...list.querySelectorAll<HTMLElement>("[data-id][role]")];
    const over = boxes.findIndex((b) => {
      const r = b.getBoundingClientRect();
      return event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top - 4 && event.clientY <= r.bottom + 4;
    });
    if (over < 0 || order[over] === dragging) return;
    // Wait until the pointer is well over the part, so unequal widths don't flip back and forth.
    const r = boxes[over].getBoundingClientRect();
    const from = order.indexOf(dragging);
    const past = over > from ? event.clientX > r.left + Math.min(r.width * 0.4, boxes[from].offsetWidth) : event.clientX < r.right - Math.min(r.width * 0.4, boxes[from].offsetWidth);
    const otherLine = Math.abs(r.top - boxes[from].getBoundingClientRect().top) > 4;
    if (!past && !otherLine) return;
    order = move(order, dragging, over);
    draw(dragging);
  };
  const onUp = () => {
    if (!dragging) return;
    const id = dragging;
    dragging = null;
    draw(id);
  };
  const onKey = (event: KeyboardEvent) => {
    const el = item(event);
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!el || !step) return;
    event.preventDefault();
    const id = el.dataset.id!;
    order = move(order, id, Math.max(0, Math.min(last(), order.indexOf(id) + step)));
    draw(id);
  };

  enable(root);
  list.innerHTML = partsHtml(order, true);
  draw();
  list.addEventListener("pointerover", (event) => {
    if (!dragging) point((event.target as Element).closest<HTMLElement>("[data-id]")?.dataset.id);
  });
  list.addEventListener("pointerleave", () => {
    if (!dragging) point();
  });
  list.addEventListener("focusin", (event) => point(item(event)?.dataset.id));
  list.addEventListener("focusout", () => point());
  list.addEventListener("pointerdown", onDown);
  list.addEventListener("pointermove", onMove);
  list.addEventListener("pointerup", onUp);
  list.addEventListener("pointercancel", onUp);
  list.addEventListener("keydown", onKey);
  trim.addEventListener("change", () => draw());
  return {
    /** The best order, with "all" or only the last turns ("trim"). */
    apply(state) {
      order = ["rules", "tools", "user", "history", "clock", "message"];
      trim.checked = state === "trim";
      draw();
    },
  };
});
