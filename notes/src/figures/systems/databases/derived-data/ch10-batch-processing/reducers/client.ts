// Browser side: press an airline and then any part of another reducer's row,
// drag it there, or move it with the up and down arrows.

import { define, part } from "#lib/figure.ts";
import { cut, move, R, whole, type Plan } from "./model.ts";
import { barsHtml, PLANS, sayHtml, toolsHtml, type Pick } from "./render.ts";

define("batch-reducers", (root) => {
  const bars = part(root, "bars");
  const tools = part(root, "tools");
  let plan: Plan = PLANS.hash();
  let pick: Pick | null = null;
  let from: { x: number; y: number; moved: boolean; held: Pick } | null = null;

  const draw = (focus: Pick | null = null) => {
    bars.innerHTML = barsHtml(plan, pick);
    tools.innerHTML = toolsHtml(plan, pick);
    part(root, "say").innerHTML = sayHtml(plan);
    if (focus) bars.querySelector<HTMLElement>(`button[data-key="${focus.key}"][data-i="${focus.i}"]`)?.focus();
  };
  const place = (p: Pick, r: number) => {
    plan = move(plan, p.key, p.i, r);
    draw(p);
  };
  const rowOf = (t: Element | null) => t?.closest<HTMLElement>("[data-r]");
  const pieceOf = (t: Element | null) => t?.closest<HTMLElement>("[data-key]");
  const named = (el: HTMLElement): Pick => ({ key: el.dataset.key!, i: Number(el.dataset.i) });

  bars.addEventListener("click", (event) => {
    const r = Number(rowOf(event.target as Element)?.dataset.r ?? NaN);
    if (Number.isNaN(r)) return;
    // With an airline in hand, whatever is pressed in another row stands for that reducer.
    if (pick && plan[pick.key][pick.i] !== r) {
      const p = pick;
      pick = null;
      return place(p, r);
    }
    const el = pieceOf(event.target as Element);
    if (!el) return;
    const p = named(el);
    pick = pick?.key === p.key && pick.i === p.i ? null : p;
    draw(p);
  });
  bars.addEventListener("keydown", (event) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    const el = pieceOf(event.target as Element);
    if (!step || !el) return;
    event.preventDefault();
    pick = named(el);
    place(pick, Math.min(R - 1, Math.max(0, plan[pick.key][pick.i] + step)));
  });

  // A drag: the pointer goes down on a piece and up over another row.
  bars.addEventListener("pointerdown", (event) => {
    const el = pieceOf(event.target as Element);
    if (!el || event.button) return;
    from = { x: event.clientX, y: event.clientY, moved: false, held: named(el) };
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
    const dragged = from?.moved ? from.held : null;
    from = null;
    if (!dragged) return;
    pick = null;
    const over = under(event);
    if (over && bars.contains(over)) place(dragged, Number(over.dataset.r));
    else draw();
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
