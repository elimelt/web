// Browser side: press an airline and then a reducer, drag it there, or move it
// with the up and down arrows.

import { define, part } from "#lib/figure.ts";
import { cut, move, R, whole, type Plan } from "./model.ts";
import { barsHtml, PLANS, sayHtml, toolsHtml, type Pick } from "./render.ts";

define("batch-reducers", (root) => {
  const bars = part(root, "bars");
  const tools = part(root, "tools");
  let plan: Plan = PLANS.hash();
  let pick: Pick | null = null;
  let from: { x: number; y: number; moved: boolean } | null = null;

  const draw = (focus = false) => {
    bars.innerHTML = barsHtml(plan, pick);
    tools.innerHTML = toolsHtml(plan, pick);
    part(root, "say").innerHTML = sayHtml(plan);
    if (focus && pick) bars.querySelector<HTMLElement>(`[data-key="${pick.key}"][data-i="${pick.i}"]`)?.focus();
  };
  const place = (r: number, focus = true) => {
    if (!pick) return;
    plan = move(plan, pick.key, pick.i, r);
    draw(focus);
  };
  const rowOf = (t: Element | null) => t?.closest<HTMLElement>("[data-r]");
  const pieceOf = (t: Element | null) => t?.closest<HTMLElement>("[data-key]");
  const choose = (el: HTMLElement) => (pick = { key: el.dataset.key!, i: Number(el.dataset.i) });

  bars.addEventListener("click", (event) => {
    const el = pieceOf(event.target as Element);
    if (el) {
      choose(el);
      return draw(true);
    }
    const row = rowOf(event.target as Element);
    if (row) place(Number(row.dataset.r));
  });
  bars.addEventListener("keydown", (event) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    const el = pieceOf(event.target as Element);
    if (!step || !el) return;
    event.preventDefault();
    choose(el);
    place(Math.min(R - 1, Math.max(0, plan[pick!.key][pick!.i] + step)));
  });

  // A drag: the pointer goes down on a piece and up over another row.
  bars.addEventListener("pointerdown", (event) => {
    const el = pieceOf(event.target as Element);
    if (!el || event.button) return;
    choose(el);
    from = { x: event.clientX, y: event.clientY, moved: false };
  });
  const under = (event: PointerEvent) => rowOf(document.elementFromPoint(event.clientX, event.clientY));
  root.addEventListener("pointermove", (event) => {
    if (!from) return;
    from.moved ||= Math.hypot(event.clientX - from.x, event.clientY - from.y) > 6;
    if (!from.moved) return;
    const over = under(event);
    for (const r of bars.children) r.classList.toggle("br-over", r === over);
  });
  root.addEventListener("pointerup", (event) => {
    const dragged = from?.moved;
    from = null;
    const over = dragged ? under(event) : null;
    if (over && bars.contains(over)) place(Number(over.dataset.r), false);
    else if (dragged) draw();
  });
  root.addEventListener("pointercancel", () => {
    from = null;
    draw();
  });

  tools.addEventListener("click", (event) => {
    const name = (event.target as Element).closest("button")?.name;
    if (name === "hash") [plan, pick] = [PLANS.hash(), null];
    if (name === "cut" && pick) plan = cut(plan, pick.key);
    if (name === "whole" && pick) [plan, pick] = [whole(plan, pick.key), { key: pick.key, i: 0 }];
    draw();
    if (name) tools.querySelector<HTMLElement>(`[name="${name}"]:not(:disabled)`)?.focus();
  });
  draw();
  return {
    /** "hash", "largest" or "pig". */
    apply(state) {
      [plan, pick] = [(PLANS[state] ?? PLANS.hash)(), null];
      draw();
    },
  };
});
