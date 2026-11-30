// Browser side of the out-of-order stepper. The build rendered the finished
// run; this enables stepping one cycle at a time, playing, and the preset's
// own control (issue order, or ROB size), re-running the model on change.

import { enableControls, frameScheduler, lookup, prefersReducedMotion } from "../../shared/dom";
import { presetKey, presets, programOf, simulate } from "./model";
import { configFor, grid, state, status } from "./render";

const STEP_MS = 650;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.oo");
  if (!figure) return () => {};
  const key = presetKey(figure.dataset.preset);
  const preset = presets[key];
  const prog = programOf(preset);
  const { part, button } = lookup(figure);
  const play = button("play");
  const cleanups: (() => void)[] = [];

  let inOrder = false;
  let robSize = preset.config.robSize;
  let cfg = configFor(key, { inOrder, robSize });
  let run = simulate(prog, cfg);
  let upto = run.cycles - 1;
  let timer = 0;

  const draw = () => {
    const scroller = part("grid");
    const left = scroller.scrollLeft;
    scroller.innerHTML = grid(prog, run, upto);
    scroller.scrollLeft = left;
    part("state").innerHTML = state(prog, run, upto, cfg.robSize);
    part("status").innerHTML = status(key, prog, run, upto, cfg);
    play.textContent = timer ? "Pause" : "Play";
  };
  const { schedule, cancel } = frameScheduler(draw);

  const stop = () => {
    if (timer) window.clearInterval(timer);
    timer = 0;
  };
  const rerun = () => {
    cfg = configFor(key, { inOrder, robSize });
    run = simulate(prog, cfg);
    upto = Math.min(upto, run.cycles - 1);
    schedule();
  };
  const on = (el: HTMLElement, ev: string, fn: () => void) => {
    el.addEventListener(ev, fn);
    cleanups.push(() => el.removeEventListener(ev, fn));
  };

  on(button("step"), "click", () => {
    stop();
    upto = upto >= run.cycles - 1 ? 0 : upto + 1;
    schedule();
  });
  on(button("back"), "click", () => {
    stop();
    upto = Math.max(0, upto - 1);
    schedule();
  });
  on(button("reset"), "click", () => {
    stop();
    upto = 0;
    schedule();
  });
  on(play, "click", () => {
    if (timer) {
      stop();
    } else {
      if (upto >= run.cycles - 1) upto = 0;
      timer = window.setInterval(
        () => {
          upto += 1;
          if (upto >= run.cycles - 1) stop();
          schedule();
        },
        prefersReducedMotion() ? STEP_MS * 2 : STEP_MS,
      );
    }
    schedule();
  });

  if (preset.control === "order") {
    const ooo = button("ooo");
    const ino = button("ino");
    const pick = (value: boolean) => {
      inOrder = value;
      ooo.setAttribute("aria-pressed", String(!value));
      ino.setAttribute("aria-pressed", String(value));
      upto = Number.MAX_SAFE_INTEGER;
      rerun();
    };
    on(ooo, "click", () => pick(false));
    on(ino, "click", () => pick(true));
  } else if (preset.control === "rob") {
    const slider = figure.querySelector<HTMLInputElement>('input[name="rob"]');
    const out = figure.querySelector<HTMLOutputElement>('output[name="robv"]');
    if (slider && out) {
      on(slider, "input", () => {
        robSize = Number(slider.value);
        out.value = String(robSize);
        upto = Number.MAX_SAFE_INTEGER;
        rerun();
      });
    }
  }

  enableControls(figure);
  return () => {
    stop();
    cancel();
    for (const c of cleanups) c();
  };
}
