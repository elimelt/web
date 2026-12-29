// Browser side: one slider moves D's change, the other the moment drawn.
import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { FROM, TO, UNIT, run } from "./model.ts";
import { readout, scene, waves } from "./render.ts";

/** Milliseconds a gate takes when the figure plays. */
const PACE = 550;

define("closing-ring", (root) => {
  const x = part<HTMLInputElement>(root, "x");
  const t = part<HTMLInputElement>(root, "t");
  const play = part<HTMLButtonElement>(root, "play");
  let r = run(x.valueAsNumber * UNIT);
  /** The slider snaps to quarters; the playing figure doesn't. */
  let now = t.valueAsNumber * UNIT;
  let running = 0;

  const draw = eachFrame(() => {
    part(root, "scene").innerHTML = scene(r, now);
    const w = waves(r, now);
    part(root, "top").innerHTML = w.top;
    part(root, "rest").innerHTML = w.rest;
  });
  const stop = () => {
    cancelAnimationFrame(running);
    running = 0;
    play.textContent = "Play";
  };
  const setX = (value: number) => {
    x.value = String(value);
    r = run(x.valueAsNumber * UNIT);
    part(root, "readout").innerHTML = readout(r);
    draw();
  };
  const setT = (value: number) => {
    stop();
    t.value = String(value);
    now = t.valueAsNumber * UNIT;
    draw();
  };
  const start = () => {
    const from = now >= TO ? FROM : now;
    let begun: number | null = null;
    play.textContent = "Pause";
    const step = (ms: number) => {
      begun ??= ms;
      now = Math.min(TO, from + ((ms - begun) / PACE) * UNIT);
      t.value = String(now / UNIT);
      draw();
      if (now < TO) running = requestAnimationFrame(step);
      else stop();
    };
    running = requestAnimationFrame(step);
  };
  x.addEventListener("input", () => setX(x.valueAsNumber));
  t.addEventListener("input", () => setT(t.valueAsNumber));
  play.addEventListener("click", () => (running ? stop() : start()));
  enable(root);
  return {
    /** "x" or "x t", in gate delays: "-1 1". */
    apply(state) {
      const [dx, moment] = state.split(" ").map(Number);
      setX(dx);
      setT(moment ?? 1);
    },
  };
});
