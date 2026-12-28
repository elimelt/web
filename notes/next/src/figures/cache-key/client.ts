// Browser side: every edit to the key serves the prompts again.

import { define, eachFrame, enable, part } from "../../lib/figure.ts";
import { loadTinyLlama } from "../../lib/tiny-llama.ts";
import { KeyError } from "./expr.ts";
import { Server } from "./model.ts";
import { rowsHtml, verdictHtml } from "./render.ts";

define("cache-key", (root) => {
  const key = part<HTMLInputElement>(root, "key");
  const presets = [...root.querySelectorAll<HTMLButtonElement>('button[name="preset"]')];
  let server: Server | null = null;

  const draw = eachFrame(() => {
    for (const b of presets) b.setAttribute("aria-pressed", String(b.value === key.value.trim()));
    if (!server) return;
    try {
      const r = server.answer(key.value);
      part(root, "rows").innerHTML = rowsHtml(r);
      part(root, "verdict").innerHTML = verdictHtml(r);
      root.classList.remove("ck-stale");
    } catch (e) {
      if (!(e instanceof KeyError)) throw e;
      part(root, "verdict").textContent = `Not a name yet: ${e.message}. This page reads slices, indexes, tuples, +, len, hash, sorted, min and max.`;
      root.classList.add("ck-stale");
    }
  });
  const set = (value: string) => {
    key.value = value;
    draw();
  };
  for (const b of presets) b.addEventListener("click", () => set(b.value));
  key.addEventListener("input", draw);
  loadTinyLlama().then(
    (model) => {
      server = new Server(model);
      enable(root);
      draw();
    },
    () => part(root, "verdict").append(" (The model did not load, so the name can’t be changed.)"),
  );
  return { apply: set };
});
