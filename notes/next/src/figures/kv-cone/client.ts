// Browser side: tap a word to swap it, or type a prompt; the model reruns.

import { define, eachFrame, enable, part } from "../../lib/figure.ts";
import { loadTinyLlama, type TinyLlama } from "../../lib/tiny-llama.ts";
import { LIMIT, SWAPS, compare, split } from "./model.ts";
import { columnsHtml, readout } from "./render.ts";

define("kv-cone", (root) => {
  const prompt = part<HTMLTextAreaElement>(root, "prompt");
  const grid = part(root, "grid");
  let model: TinyLlama | null = null;

  const draw = eachFrame(() => {
    if (!model) return;
    if (!split(prompt.value).length) {
      grid.innerHTML = "";
      part(root, "next").textContent = "";
      part(root, "readout").textContent = "Type a prompt to compare.";
      return;
    }
    const focus = document.activeElement?.closest<HTMLButtonElement>("button.kc-word");
    const keep = focus && grid.contains(focus) ? focus.value : null;
    const view = compare(model, prompt.value);
    grid.innerHTML = columnsHtml(view, true);
    part(root, "next").textContent = view.next.word;
    part(root, "readout").textContent = readout(view) + (prompt.value.length >= LIMIT ? ` A prompt here can have ${LIMIT} characters.` : "");
    if (keep !== null) grid.querySelector<HTMLButtonElement>(`button[value="${keep}"]`)?.focus();
  });
  grid.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button.kc-word");
    if (!b) return;
    const words = split(prompt.value);
    words[Number(b.value)] = SWAPS[words[Number(b.value)]];
    prompt.value = words.join(" ");
    draw();
  });
  prompt.addEventListener("input", draw);
  prompt.addEventListener("keydown", (event) => {
    if (event.key === "Enter") event.preventDefault();
  });
  loadTinyLlama().then(
    (m) => {
      model = m;
      enable(root);
      draw();
    },
    () => (part(root, "readout").textContent = "The model did not load, so this shows one recorded change."),
  );
  return {
    apply(state) {
      prompt.value = state;
      draw();
    },
  };
});
