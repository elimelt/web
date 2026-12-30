// Browser side: grips move with a pointer or the arrow keys. The window is
// rebuilt at every step, and the last task refills it.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import type { Task } from "../shared/schedule.ts";
import { LONGEST, OPENING, add, lightest, remove, set, view } from "./model.ts";
import { lanes, readout } from "./render.ts";

type What = "c" | "t";

define("rt-full-window", (root) => {
  const board = part(root, "lanes");
  let tasks = OPENING;
  /** The lowest load found, for each number of tasks. */
  const lowest = new Map<number, number>();
  let held: { i: number; what: What; x: number; from: number; tasks: Task[] } | null = null;

  const draw = (focus?: { i: number; what: What }) => {
    const v = view(tasks);
    const n = tasks.length;
    lowest.set(n, Math.min(v.load, lowest.get(n) ?? 1));
    board.innerHTML = lanes(v, true);
    part(root, "readout").innerHTML = readout(v, lowest.get(n)!);
    part<HTMLButtonElement>(root, "add").disabled = add(tasks) === tasks;
    part<HTMLButtonElement>(root, "remove").disabled = n < 3;
    if (focus) board.querySelector<HTMLElement>(`[data-task="${focus.i}"][data-what="${focus.what}"]`)?.focus({ preventScroll: true });
  };
  const soon = eachFrame(() => draw(held ?? undefined));
  const grip = (event: Event) => (event.target as Element).closest<HTMLElement>("[data-what]");

  board.addEventListener("pointerdown", (event) => {
    const el = grip(event);
    if (!el || event.button) return;
    event.preventDefault();
    const i = Number(el.dataset.task);
    const what = el.dataset.what as What;
    held = { i, what, x: event.clientX, from: tasks[i][what], tasks };
    board.setPointerCapture(event.pointerId);
    draw(held);
  });
  board.addEventListener("pointermove", (event) => {
    if (!held) return;
    const width = board.querySelector(".rt-track")!.getBoundingClientRect().width || 1;
    // Always from where the drag began, so going back undoes it.
    tasks = set(held.tasks, held.i, held.what, Math.max(1, Math.round(held.from + ((event.clientX - held.x) / width) * LONGEST)));
    soon();
  });
  const drop = () => (held = null);
  board.addEventListener("pointerup", drop);
  board.addEventListener("pointercancel", drop);
  board.addEventListener("keydown", (event) => {
    const el = grip(event);
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[event.key];
    if (!el || !step) return;
    event.preventDefault();
    const i = Number(el.dataset.task);
    const what = el.dataset.what as What;
    tasks = set(tasks, i, what, Math.max(1, tasks[i][what] + step));
    draw({ i, what });
  });
  part(root, "add").addEventListener("click", () => {
    tasks = add(tasks);
    draw();
  });
  part(root, "remove").addEventListener("click", () => {
    tasks = remove(tasks);
    draw();
  });

  enable(root);
  draw();
  return {
    /** The lightest set of so many tasks. */
    apply(state) {
      tasks = lightest(Number(state));
      draw();
    },
  };
});
