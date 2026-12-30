// Browser side: the bound, the slow worker, and blocks that can be stretched
// with a pointer or the keyboard. Every change replays the run.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { MAX_STRETCH, STALL, START, WINDOW, named, picture, type State } from "./model.ts";
import { lanesHtml, scoreHtml } from "./render.ts";

define("late-timeline", (root) => {
  const lanes = part(root, "lanes");
  const slow = part<HTMLInputElement>(root, "slow");
  const bounds = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  // Two of these on a page must not share one choice.
  for (const b of bounds) b.name = `lt-bound-${root.id}`;
  let s: State = { ...START, stretch: { ...START.stretch } };
  let focus = "1:2";
  let hold = false;
  let drag: { key: string; x: number; from: number; moved: boolean } | null = null;

  const draw = () => {
    const p = picture(s);
    lanes.innerHTML = lanesHtml(s, p, focus, true);
    part(root, "score").innerHTML = scoreHtml(p);
    slow.checked = s.slow;
    for (const b of bounds) b.checked = b.value === (Number.isFinite(s.bound) ? `${s.bound}` : "none");
    if (hold) lanes.querySelector<HTMLElement>(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
    hold = false;
  };
  const soon = eachFrame(draw);
  const set = (key: string, by: number) => {
    const { [key]: _, ...rest } = s.stretch;
    const to = Math.round(Math.max(1, Math.min(MAX_STRETCH, by)) * 4) / 4;
    s = { ...s, stretch: to > 1 ? { ...rest, [key]: to } : rest };
    focus = key;
    hold = true;
  };
  const toggle = (key: string) => set(key, s.stretch[key] ? 1 : STALL);
  const at = (event: Event) => (event.target as Element).closest<HTMLElement>("[data-key]")?.dataset.key;

  enable(root);
  draw();
  for (const b of bounds)
    b.addEventListener("change", () => {
      s = { ...s, bound: b.value === "none" ? Infinity : Number(b.value) };
      draw();
    });
  slow.addEventListener("change", () => {
    s = { ...s, slow: slow.checked };
    draw();
  });
  lanes.addEventListener("pointerdown", (event) => {
    const key = at(event);
    if (!key || event.button) return;
    event.preventDefault();
    drag = { key, x: event.clientX, from: s.stretch[key] ?? 1, moved: false };
    lanes.setPointerCapture(event.pointerId);
  });
  lanes.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 4) return;
    drag.moved = true;
    const step = lanes.querySelector(".lt-lane")!.getBoundingClientRect().width / WINDOW;
    // Worker 4's steps are drawn twice as long while it is slow.
    set(drag.key, drag.from + dx / step / (s.slow && drag.key.startsWith("3:") ? 2 : 1));
    soon();
  });
  lanes.addEventListener("pointerup", () => {
    if (drag && !drag.moved) {
      toggle(drag.key);
      draw();
    }
    drag = null;
  });
  lanes.addEventListener("pointercancel", () => (drag = null));
  lanes.addEventListener("keydown", (event) => {
    const key = at(event);
    if (!key) return;
    if (event.key === "Enter" || event.key === " ") toggle(key);
    else if (event.key === "+" || event.key === "=" || event.key === "-") set(key, (s.stretch[key] ?? 1) + (event.key === "-" ? -1 : 1));
    else {
      const [dw, dc] = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key] ?? [0, 0];
      if (!dw && !dc) return;
      const [w, c] = key.split(":").map(Number);
      const next = `${w + dw}:${c + dc}`;
      if (lanes.querySelector(`[data-key="${next}"]`)) focus = next;
      hold = true;
    }
    event.preventDefault();
    draw();
  });
  return {
    /** "stall 1", "slow 3", "slow none", "even 0". */
    apply(state) {
      s = named(state);
      draw();
    },
  };
});
