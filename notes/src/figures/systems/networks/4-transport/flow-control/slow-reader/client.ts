// Browser side: the connection runs in real time from the reader's first
// action, stops when it leaves the screen or nobody has touched it for a while.

import { define, enable, part } from "#lib/figure.ts";
import type { Connection } from "./model.ts";
import { chart, marks, opening, status, tally } from "./render.ts";
import { count } from "#lib/format.ts";

const IDLE = 60_000; // ms without an action before the clock stops
const REPEAT = 300; // ms between calls while a button is held
const SIPS = 30;

define("flow-reader", (root) => {
  const lose = part<HTMLInputElement>(root, "lose");
  const eager = part<HTMLInputElement>(root, "eager");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let c: Connection = opening();
  let script: { at: number; n: number }[] = [];
  let running = false;
  let seen = true;
  let last = 0;
  let touched = 0;
  let drawn = 0;

  const set = (name: string, text: string) => {
    const el = part(root, name);
    if (el.textContent !== text) el.textContent = text;
  };
  const draw = () => {
    part(root, "chart").innerHTML = chart(c);
    part(root, "marks").innerHTML = marks(c);
    const s = status(c);
    set("text", s.text);
    set("wait", s.wait);
    set("heard", `${count(c.lastHeard)} bytes`);
    set("room", `${count(c.free)} bytes`);
    set("tally", tally(c));
    lose.checked = c.loseNext;
  };
  const frame = (t: number) => {
    if (!running) return;
    if (!seen || t - touched > IDLE) {
      running = false;
      return;
    }
    const to = c.now + Math.min(100, t - last); // a hidden tab doesn't catch up
    last = t;
    while (script.length && script[0].at <= to) {
      const next = script.shift()!;
      c.advance(next.at);
      c.recv(next.n);
      touched = t;
    }
    c.advance(to);
    if (!calm.matches || t - drawn > 400) {
      drawn = t;
      draw();
    }
    requestAnimationFrame(frame);
  };
  const start = () => {
    touched = performance.now();
    if (running) return;
    running = true;
    last = touched;
    requestAnimationFrame(frame);
  };
  const recv = (n: number) => {
    script = [];
    c.greedy = false;
    c.recv(n);
    start();
    draw();
  };

  let held = 0;
  const release = () => {
    if (held) c.greedy = false;
    clearInterval(held);
    held = 0;
  };
  for (const [name, n] of [["all", 65536], ["sip", 200]] as const) {
    const b = part<HTMLButtonElement>(root, name);
    b.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      release();
      recv(n);
      // Held down, the large read takes everything as it comes.
      held = window.setInterval(() => {
        recv(n);
        c.greedy = n > 200;
      }, REPEAT);
    });
    for (const end of ["pointerup", "pointerleave", "pointercancel"] as const) b.addEventListener(end, release);
    // From the keyboard, or a screen reader, a click comes without a pointer.
    b.addEventListener("click", (event) => {
      if (event.detail === 0) recv(n);
    });
    b.addEventListener("contextmenu", (event) => event.preventDefault());
  }
  lose.addEventListener("change", () => {
    c.loseNext = lose.checked;
    start();
  });
  eager.addEventListener("change", () => {
    c.eager = eager.checked;
    start();
  });
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    if (seen && c.now > opening().now) start();
  }).observe(root);
  enable(root);

  return {
    /** "read", "lose", "sips", "eager" or "busy": the program wakes up and does that. */
    apply(state) {
      release();
      c = opening();
      c.loseNext = state === "lose";
      c.eager = eager.checked = state === "eager";
      script = [];
      if (state === "sips" || state === "eager") script = Array.from({ length: SIPS }, (_, i) => ({ at: c.now + i * REPEAT, n: 200 }));
      else if (state !== "asleep") c.recv(65536);
      c.greedy = state === "busy";
      start();
      draw();
    },
  };
});
