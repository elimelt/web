// Browser side: every edit goes before the kernel again, in a worker with a time limit.

import { define, part } from "#lib/figure.ts";
import type { Outcome } from "./model.ts";
import { PROGRAMS } from "./programs.ts";
import { questions, result } from "./render.ts";

const LIMIT = 1000;

define("exo-owns", (root) => {
  const code = part<HTMLTextAreaElement>(root, "source");
  const list = part(root, "questions");
  const said = part(root, "result");
  let worker: Worker | null = null;
  let clock = 0;
  let pause = 0;

  const show = (o: Outcome): void => {
    list.innerHTML = questions(o);
    said.textContent = result(o);
    root.classList.toggle("ow-won", !o.error && o.steps[2]?.ok === true);
  };
  const stop = (): void => {
    clearTimeout(clock);
    worker?.terminate();
    worker = null;
  };
  // A new worker for each run: whatever the last program left behind is gone.
  const run = (): void => {
    stop();
    const mine = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker = mine;
    mine.addEventListener("error", () => {
      if (worker !== mine) return;
      stop();
      show({ steps: [], error: "The code could not be run here." });
    });
    mine.addEventListener("message", ({ data }: MessageEvent<Outcome | "ready">) => {
      if (worker !== mine) return;
      if (data !== "ready") {
        stop();
        return show(data);
      }
      // The limit counts from here, not from when the worker began to load.
      clock = window.setTimeout(() => {
        stop();
        show({ steps: [], error: "Stopped after one second. The code may contain an endless loop." });
      }, LIMIT);
      mine.postMessage(code.value);
    });
  };
  const fit = (): void => {
    code.rows = Math.max(4, code.value.split("\n").length);
  };

  code.addEventListener("input", () => {
    fit();
    clearTimeout(pause);
    pause = window.setTimeout(run, 250);
  });
  code.readOnly = false;

  return {
    apply(state) {
      clearTimeout(pause);
      code.value = PROGRAMS[state] ?? code.value;
      fit();
      run();
    },
  };
});
