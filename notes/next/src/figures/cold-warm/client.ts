// Browser side: times the page's own model on the reader's machine.

import { define, enable, part } from "../../lib/figure.ts";
import { loadTinyLlama } from "../../lib/tiny-llama.ts";
import { time } from "./model.ts";

const RUNS = 5;

define("cold-warm", (root) => {
  const run = part<HTMLButtonElement>(root, "run");
  const note = part(root, "note");
  const pause = () => new Promise<void>((done) => setTimeout(done, 0));
  const ms = (v: number) => `${v < 10 ? v.toFixed(1) : v.toFixed(0)} ms`;
  const onRun = async () => {
    run.disabled = true;
    note.textContent = "Running…";
    try {
      const r = await time(await loadTinyLlama(), RUNS, pause);
      part<HTMLOutputElement>(root, "cold").value = ms(r.cold);
      part<HTMLOutputElement>(root, "cached").value = ms(r.cached);
      note.textContent = `${(r.cold / Math.max(r.cached, 0.1)).toFixed(0)} times sooner${r.same ? ", with identical output" : ""}. Median of ${RUNS} runs.`;
      run.textContent = "Again";
    } catch {
      note.textContent = "The model did not load.";
    }
    run.disabled = false;
  };
  enable(root);
  run.addEventListener("click", onRun);
  return { apply: onRun };
});
