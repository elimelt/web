// Runs the reader's code away from the page, so that a loop without an end
// can be stopped: client.ts ends this worker when an answer is overdue.

import { runAll, TESTS, TWO } from "./model.ts";

addEventListener("message", ({ data }: MessageEvent<{ source: string; lag: number; two: boolean }>) => {
  try {
    postMessage({ results: runAll(data.source, data.lag, data.two ? [...TESTS, TWO] : TESTS) });
  } catch (e) {
    postMessage({ error: e instanceof Error ? (e.name === "Error" ? e.message : `${e.name}: ${e.message}`) : String(e) });
  }
});
postMessage({ ready: true });
