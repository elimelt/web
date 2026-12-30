// Browser side: every edit runs the tests again, in a worker with a time limit.

import { define, part } from "#lib/figure.ts";
import { TESTS, TWO, type Result } from "./model.ts";
import { COUNT, PROGRAMS } from "./programs.ts";
import { log, paint, panels, score } from "./render.ts";

const LIMIT = 1000;

define("controller-repair", (root) => {
  const code = part<HTMLTextAreaElement>(root, "source");
  const said = part(root, "said");
  const lags = [...root.querySelectorAll<HTMLInputElement>('input[name="lag"]')];
  let results: Result[] = [];
  let chosen = TESTS[0].id;
  let two = false;
  let worker: Worker | null = null;
  let ready = false;
  let busy = false;
  let again = false;
  let clock = 0;
  let pause = 0;

  const tests = () => (two ? [...TESTS, TWO] : TESTS);

  const showLog = (): void => {
    const i = results.findIndex((r) => r.id === chosen);
    if (i < 0) return;
    const test = tests()[i];
    part(root, "log").innerHTML = log(results[i], test.copies);
    part(root, "log").scrollTop = 0;
    part(root, "which").innerHTML = `Every run in <b>${test.title}</b>`;
  };
  const showTests = (): void => {
    const grid = part(root, "tests");
    const had = grid.contains(document.activeElement);
    grid.innerHTML = panels(results, tests(), chosen);
    if (had) grid.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    part(root, "score").textContent = score(results);
    showLog();
  };
  // What the text puts in the editor replaces what the reader wrote, so keep that.
  let own = "";
  const ours = (source: string): boolean => Object.values(PROGRAMS).some((p) => p.trim() === source.trim());
  const back = (words: string, source: () => string): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = words;
    b.addEventListener("click", () => {
      set(source());
      code.focus({ preventScroll: true });
    });
    return b;
  };
  const toStart = back("Restore the original code", () => COUNT.trimEnd());
  const toOwn = back("Restore your version", () => own);
  const tell = (text: string, stale = false): void => {
    said.textContent = text;
    root.classList.toggle("cr-stale", stale);
  };
  const offer = (): void => {
    const now = code.value.trim();
    part(root, "back").replaceChildren(...(now === COUNT.trim() ? [] : [toStart]), ...(own && own.trim() !== now ? [toOwn] : []));
  };

  const stop = (): void => {
    clearTimeout(clock);
    worker?.terminate();
    worker = null;
    ready = busy = false;
  };
  const send = (): void => {
    if (!worker) {
      worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      worker.addEventListener("error", () => {
        stop();
        tell("The tests could not be started here.", true);
      });
      worker.addEventListener("message", ({ data }) => {
        if (data.ready) {
          ready = true;
          return send();
        }
        clearTimeout(clock);
        busy = false;
        if (again) return send();
        if (data.error) return tell(data.error, true);
        results = data.results;
        const broke = results.find((r) => r.error);
        tell(broke ? `In “${tests()[results.indexOf(broke)].title}”: ${broke.error}` : "");
        showTests();
      });
      return;
    }
    if (!ready) return;
    again = busy;
    if (busy) return;
    busy = true;
    // The limit counts from here, not from when the worker began to load.
    clock = window.setTimeout(() => {
      stop();
      tell("Stopped after one second, probably because of an endless loop.", true);
    }, LIMIT);
    worker.postMessage({ source: code.value, lag: Number(lags.find((l) => l.checked)?.value ?? 50), two });
  };
  const draw = (): void => {
    part(root, "paint").innerHTML = paint(code.value);
    offer();
  };
  const set = (source: string): void => {
    if (!ours(code.value)) own = code.value;
    code.value = source;
    draw();
    send();
  };

  code.addEventListener("input", () => {
    draw();
    clearTimeout(pause);
    pause = window.setTimeout(send, 250);
  });
  for (const l of lags) l.addEventListener("change", send);
  part(root, "tests").addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="test"]');
    if (!b) return;
    chosen = b.value;
    if (!results.length) return send();
    for (const o of root.querySelectorAll('button[name="test"]')) o.setAttribute("aria-pressed", String(o === b));
    showLog();
  });
  code.readOnly = false;
  for (const l of lags) l.disabled = false;
  draw();

  // "names", "wait fresh", "count now", "events asleep", "two", "names two"
  return {
    apply(state) {
      let source = code.value;
      for (const word of state.split(" ")) {
        if (word in PROGRAMS) {
          source = PROGRAMS[word].trimEnd();
          two = false;
          for (const l of lags) l.checked = l.value === "50";
        } else if (word === "now") for (const l of lags) l.checked = l.value === "0";
        else if (word === TWO.id) {
          two = true;
          chosen = word;
        } else chosen = word;
      }
      set(source);
    },
  };
});
