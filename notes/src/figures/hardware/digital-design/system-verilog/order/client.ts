// Browser side: lines are dragged, or moved with the arrow keys, and an
// operator switches when pressed. The circuit is drawn again at every change.

import { define, enable, part } from "#lib/figure.ts";
import { isChain, move, START, wiring, type Block } from "./model.ts";
import { flopsSvg, linesHtml, sayHtml } from "./render.ts";

define("sv-line-order", (root) => {
  const list = part(root, "lines");
  const flops = root.querySelector("[data-part=flops]")!;
  const tried = new Map<string, Map<string, boolean>>(); // operators -> order -> chain?
  let block: Block = START;
  let dragging: number | null = null;

  const draw = (focus?: string) => {
    list.innerHTML = linesHtml(block);
    enable(root);
    if (dragging !== null) list.querySelector(`[data-id="${dragging}"]`)!.classList.add("so-held");
    flops.innerHTML = flopsSvg(block);
    const key = block.ops.join(" ");
    const orders = tried.get(key) ?? new Map<string, boolean>();
    tried.set(key, orders.set(block.order.join(""), isChain(wiring(block))));
    part(root, "say").innerHTML = sayHtml(block, orders.size, [...orders.values()].filter(Boolean).length);
    if (focus) list.querySelector<HTMLElement>(focus)?.focus();
  };
  const id = (event: Event): number | null => {
    const li = (event.target as Element).closest<HTMLElement>("li");
    return li && Number(li.dataset.id);
  };
  const put = (line: number, to: number) => {
    const order = move(block.order, line, to);
    if (order.join() === block.order.join()) return;
    block = { ...block, order };
    draw(`[data-id="${line}"] .so-grip`);
  };

  list.addEventListener("click", (event) => {
    if (!(event.target as Element).closest(".so-op")) return;
    const line = id(event)!;
    block = { ...block, ops: block.ops.map((op, i) => (i === line ? (op === "=" ? "<=" : "=") : op)) };
    draw(`[data-id="${line}"] .so-op`);
  });
  list.addEventListener("keydown", (event) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    const line = id(event);
    if (!step || line === null) return;
    event.preventDefault();
    put(line, block.order.indexOf(line) + step);
  });
  list.addEventListener("pointerdown", (event) => {
    if (event.button || (event.target as Element).closest(".so-op")) return;
    const line = id(event);
    if (line === null) return;
    event.preventDefault();
    dragging = line;
    list.setPointerCapture(event.pointerId);
    draw(`[data-id="${line}"] .so-grip`);
  });
  list.addEventListener("pointermove", (event) => {
    if (dragging === null) return;
    // Three rows of one height: the pointer's share of the list is the place.
    const box = list.getBoundingClientRect();
    put(dragging, Math.max(0, Math.min(2, Math.floor(((event.clientY - box.top) / box.height) * 3))));
  });
  const drop = () => {
    if (dragging === null) return;
    const line = dragging;
    dragging = null;
    draw(`[data-id="${line}"] .so-grip`);
  };
  list.addEventListener("pointerup", drop);
  list.addEventListener("pointercancel", drop);

  draw();
  return {
    apply(state) {
      block = state === "reversed" ? { order: [2, 1, 0], ops: ["=", "=", "="] } : { order: [0, 1, 2], ops: ["<=", "<=", "<="] };
      draw();
    },
  };
});
