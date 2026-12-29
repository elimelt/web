// Browser side: people are dragged up and down, or moved with the arrow keys,
// and the leftovers are found again. Pointing at a strip picks out its people.

import { define, part } from "#lib/figure.ts";
import { MEET, MOST, REQUESTS, leftovers, move, sorted, type Leftover } from "./model.ts";
import { allText, beforeHtml, detailText, peopleHtml, placeLabel, scoreHtml, stripsHtml } from "./render.ts";

define("dp-asking-order", (root) => {
  const list = part(root, "people");
  const strips = root.querySelector<SVGSVGElement>('[data-part="strips"]')!;
  let order = [...REQUESTS];
  let all: Leftover[] = [];
  let held = -1;

  const draw = () => {
    order.forEach((q, i) => {
      const el = list.querySelector<HTMLElement>(`[data-id="${q.id}"]`)!;
      if (list.children[i] !== el) list.insertBefore(el, list.children[i]);
      el.classList.toggle("ao-held", i === held);
      el.setAttribute("aria-label", placeLabel(q, i));
    });
    all = leftovers(order);
    strips.innerHTML = stripsHtml(all);
    strips.setAttribute("aria-label", `${all.length} strips, one for every set of people the answers can leave open`);
    part(root, "score").innerHTML = scoreHtml(all);
    part(root, "before").innerHTML = beforeHtml(all);
    pick(-1);
  };

  /** Shows one leftover: its strip, its people, and how many answers lead there. */
  const pick = (x: number) => {
    const l = all[x];
    strips.innerHTML = l ? stripsHtml(all).replace('class="ao-open"', 'class="ao-open ao-back" opacity=".3"') + stripsHtml(all.map((o, i) => (i === x ? o : { ...o, open: 0 }))).replace(/<path class="ao-gone"[^>]*>/, "") : stripsHtml(all);
    [...list.children].forEach((el, y) => el.classList.toggle("ao-out", !!l && !(l.open & (1 << y))));
    part(root, "detail").textContent = l ? detailText(order, l) : allText(all);
  };

  const place = (event: PointerEvent): number => {
    const box = list.getBoundingClientRect();
    const y = Math.floor(((event.clientY - box.top) / box.height) * order.length);
    return Math.max(0, Math.min(order.length - 1, y));
  };
  const go = (from: number, to: number) => {
    const focused = document.activeElement as HTMLElement | null;
    order = move(order, from, to);
    draw();
    // Moving an element in the page takes the focus off it.
    if (focused && list.contains(focused)) focused.focus();
  };

  list.innerHTML = peopleHtml(order, true);
  list.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    event.preventDefault();
    held = place(event);
    list.setPointerCapture(event.pointerId);
    (list.children[held] as HTMLElement).focus({ preventScroll: true });
    draw();
  });
  list.addEventListener("pointermove", (event) => {
    if (held < 0) return;
    const to = place(event);
    if (to === held) return;
    const from = held;
    held = to;
    go(from, to);
  });
  const drop = () => {
    if (held < 0) return;
    held = -1;
    draw();
  };
  list.addEventListener("pointerup", drop);
  list.addEventListener("pointercancel", drop);
  list.addEventListener("keydown", (event) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    const from = [...list.children].indexOf((event.target as Element).closest("li")!);
    if (!step || from < 0) return;
    event.preventDefault();
    const to = from + step;
    if (to >= 0 && to < order.length) go(from, to);
  });

  const over = (event: PointerEvent) => {
    const box = strips.getBoundingClientRect();
    pick(Math.floor(((event.clientX - box.left) / box.width) * MOST));
  };
  strips.addEventListener("pointermove", over);
  strips.addEventListener("pointerdown", over);
  strips.addEventListener("pointerleave", (event) => {
    // A finger that lifts has left; keep what it tapped until the next change.
    if (event.pointerType === "mouse") pick(-1);
  });
  draw();
  return {
    apply(state) {
      order = sorted(state === "meet" ? "last" : state);
      draw();
      if (state === "meet") pick(all.findIndex((l) => order.every((q, i) => !!(l.open & (1 << i)) === MEET.includes(q.id))));
    },
  };
});
