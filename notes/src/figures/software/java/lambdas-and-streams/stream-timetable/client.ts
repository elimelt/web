// Browser side: drag a line of the program, switch it off, or choose another
// end; the run is worked out and drawn again.

import { define, enable, part } from "#lib/figure.ts";
import { move, read, type End, type Op } from "./model.ts";
import { FIRST, drawing, opAt, says, ROW } from "./render.ts";

define("java-stream-timetable", (root) => {
  let { lines, end } = read(root.dataset.start ?? FIRST);
  let held: { op: Op; from: number; y: number } | null = null;
  const ops = part(root, "ops");
  const row = (op: Op) => ops.querySelector<HTMLElement>(`[data-op="${op}"]`)!;

  const draw = () => {
    lines.forEach(({ op, on }, i) => {
      const el = row(op);
      el.style.top = `${opAt(i)}px`;
      el.classList.toggle("tt-cut", !on);
      el.classList.toggle("tt-held", held?.op === op);
      el.querySelector("input")!.checked = on;
      el.querySelector("button")!.setAttribute("aria-label", `Move .${op}() with the arrow keys, line ${i + 1} of ${lines.length}`);
    });
    for (const b of root.querySelectorAll<HTMLElement>("[data-end]")) b.setAttribute("aria-pressed", String(b.dataset.end === end));
    part(root, "run").innerHTML = drawing(lines, end);
    part(root, "says").innerHTML = says(lines, end);
  };

  /** Puts the rows in reading order without taking out the one in use. */
  const settle = (op: Op) => {
    const at = lines.findIndex((l) => l.op === op);
    const here = row(op);
    lines.forEach((l, i) => {
      if (i < at) ops.insertBefore(row(l.op), here);
      else if (i > at) ops.append(row(l.op));
    });
  };

  const opOf = (event: Event) => (event.target as Element).closest<HTMLElement>(".tt-grip")?.closest<HTMLElement>("[data-op]")?.dataset.op as Op | undefined;
  ops.addEventListener("pointerdown", (event) => {
    const op = opOf(event);
    if (!op || event.button) return;
    event.preventDefault();
    row(op).querySelector("button")!.focus();
    ops.setPointerCapture(event.pointerId);
    held = { op, from: lines.findIndex((l) => l.op === op), y: event.clientY };
    draw();
  });
  ops.addEventListener("pointermove", (event) => {
    if (!held) return;
    const to = held.from + Math.round((event.clientY - held.y) / ROW);
    const next = move(lines, held.op, to);
    if (next.some((l, i) => l !== lines[i])) {
      lines = next;
      draw();
    }
  });
  for (const type of ["pointerup", "pointercancel"] as const) {
    ops.addEventListener(type, () => {
      if (!held) return;
      const { op } = held;
      held = null;
      settle(op);
      draw();
    });
  }
  ops.addEventListener("keydown", (event) => {
    const op = opOf(event);
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!op || !step) return;
    event.preventDefault();
    lines = move(lines, op, lines.findIndex((l) => l.op === op) + step);
    settle(op);
    draw();
  });
  ops.addEventListener("change", (event) => {
    const op = (event.target as Element).closest<HTMLElement>("[data-op]")?.dataset.op;
    lines = lines.map((l) => (l.op === op ? { ...l, on: (event.target as HTMLInputElement).checked } : l));
    draw();
  });
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-end]");
    if (!b) return;
    end = b.dataset.end as End;
    draw();
  });
  enable(root);
  return {
    apply(state) {
      ({ lines, end } = read(state));
      settle(lines[0].op);
      draw();
    },
    target: () => part(root, "run"),
  };
});
