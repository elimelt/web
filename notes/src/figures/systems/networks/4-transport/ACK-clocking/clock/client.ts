// Browser side: the path runs 300 times slower than real time while it is on
// the screen, and stops when nobody has touched it for a while.

import { define, enable, part } from "#lib/figure.ts";
import { Path, settled } from "./model.ts";
import { NARROW, START_WINDOW, WIDE, opening, reading, scene, strip } from "./render.ts";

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
    /** "start": the first packet leaves now. A number: that window, raised or lowered from ten. "half", "hold": that happens to a window of ten, "hold14" to one of 14. */
    apply(state) {
      const w = state === "hold14" ? 14 : Number(state) || START_WINDOW;
      path = state === "start" ? new Path(w) : settled(state === "hold14" ? w : START_WINDOW);
      half.checked = state === "half";
      if (half.checked) path.setHalf(true);
      if (state.startsWith("hold")) path.hold();
      path.setWindow(w);
      windowInput.value = String(w);
      act();
    },
  };
});
