// Browser side: times the page's own model on the reader's machine.

import { define, enable, part } from "../../lib/figure.ts";
import { loadTinyLlama } from "../../lib/tiny-llama.ts";
import { time } from "./model.ts";
import { ms, width } from "./render.ts";

const RUNS = 5;

define("cold-warm", (root) => {
  const run = part<HTMLButtonElement>(root, "run");
  const note = part(root, "note");
  const pause = () => new Promise<void>((done) => setTimeout(done, 0));
  const onRun = async () => {
    run.disabled = true;
    note.textContent = "Running…";
    try {
      const r = await time(await loadTinyLlama(), RUNS, pause);
      for (const k of ["cold", "cached"] as const) {
        part<HTMLOutputElement>(root, k).value = ms(r[k]);
        part(root, `${k}-bar`).style.width = width(r[k], Math.max(r.cold, r.cached));
      }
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
