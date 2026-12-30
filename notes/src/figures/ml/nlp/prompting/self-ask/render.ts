// One run of self_ask(), recorded by prompting-experiments/test_prompts.py:
// where each part of the text came from ("you" is the prompt).

import { esc } from "#lib/format.ts";

export interface Part { by: "you" | "model" | "search"; text: string }

export function render(trace: Part[]): string {
  return trace
    .map(({ by, text }, i) => {
      const lines = text.split("\n").map((l) => `<span>${esc(l.trim())}</span>`).join("");
      const stop = by === "model" && trace[i + 1] ? `<span class="ps-stop">stopped here</span>` : "";
      return `<div class="ps-part ps-${by}"><b>${by === "you" ? "prompt" : by}</b><div>${lines}${stop}</div></div>`;
    })
    .join("");
}
