// Browser side: the path runs 300 times slower than real time while it is on
// the screen, and stops when nobody has touched it for a while.

import { define, enable, part } from "#lib/figure.ts";
import { Path, settled } from "./model.ts";
import { NARROW, WIDE, opening, reading, scene, strip } from "./render.ts";

const SLOWDOWN = 300;
const IDLE = 45_000; // ms without an action before the clock stops

define("ack-clock", (root) => {
  const windowInput = part<HTMLInputElement>(root, "window");
  const half = part<HTMLInputElement>(root, "half");
  const play = part<HTMLButtonElement>(root, "play");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let path: Path = opening();
  let running = false;
  let stopped = calm.matches; // by the reader, or because they asked for less motion
  let seen = false;
  let last = 0;
  let touched = 0;

  const set = (name: string, text: string) => {
    const el = part(root, name);
    if (el.textContent !== text) el.textContent = text;
  };
  const draw = () => {
    for (const [size, tail] of [[WIDE, "w"], [NARROW, "n"]] as const) {
      part(root, `scene-${tail}`).innerHTML = scene(path, size);
      part(root, `strip-${tail}`).innerHTML = strip(path, size);
    }
    const r = reading(path);
    set("busy", r.busy);
    set("waiting", r.waiting);
    set("trip", r.trip);
    set("size", String(path.window));
    set("rate", half.checked ? "5" : "10");
    set("slot", half.checked ? "2.4" : "1.2");
    set("play", running ? "Pause" : "Play");
  };
  const frame = (t: number) => {
    if (!running) return;
    if (!seen || t - touched > IDLE) {
      running = false;
      draw();
      return;
    }
    // A tab that was hidden doesn't catch up.
    path.advance(path.now + Math.round((Math.min(100, t - last) * 1e6) / SLOWDOWN));
    last = t;
    draw();
    requestAnimationFrame(frame);
  };
  const start = () => {
    touched = performance.now();
    if (running || stopped) return;
    running = true;
    last = touched;
    requestAnimationFrame(frame);
  };
  /** Something the reader did: it has to be seen to move. */
  const act = () => {
    stopped = false;
    start();
    draw();
  };

  windowInput.addEventListener("input", () => {
    path.setWindow(Number(windowInput.value));
    act();
  });
  half.addEventListener("change", () => {
    path.setHalf(half.checked);
    act();
  });
  part(root, "hold").addEventListener("click", () => {
    path.hold();
    act();
  });
  play.addEventListener("click", () => {
    if (running) {
      running = false;
      stopped = true;
      draw();
    } else act();
  });
  new IntersectionObserver(
    ([e]) => {
      seen = e.isIntersecting;
      if (seen) start();
    },
    { threshold: 0.3 },
  ).observe(root);
  enable(root);
  draw();

  return {
    /** A number: that window; one above ten is raised from ten. "half", "hold": that happens to a window of ten. */
    apply(state) {
      const w = Number(state) || 10;
      path = settled(Math.min(w, 10));
      half.checked = state === "half";
      if (half.checked) path.setHalf(true);
      if (state === "hold") path.hold();
      path.setWindow(w);
      windowInput.value = String(w);
      act();
    },
  };
});
