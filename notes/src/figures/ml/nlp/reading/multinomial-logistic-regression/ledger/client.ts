// The reader first guesses which weights change most, then sees the
// corrections, takes steps, and changes the review or what a person called it.

import { define, part } from "#lib/figure.ts";
import { MOST, named, start, step, type State } from "./model.ts";
import { noteHtml, reviewHtml, tableHtml } from "./render.ts";

define("mlr-ledger", (root) => {
  const table = part(root, "table");
  const go = part<HTMLButtonElement>(root, "go");
  const again = part<HTMLButtonElement>(root, "again");
  let s: State = start(false);

  const draw = () => {
    // Redrawing replaces the control in use, so find it again afterwards.
    const old = document.activeElement as HTMLElement | null;
    const at = old && table.contains(old)
      ? old.matches("input") ? `input[value="${(old as HTMLInputElement).value}"]` : ["cell", "less", "more"].filter((k) => old.dataset[k]).map((k) => `[data-${k}="${old.dataset[k]}"]`)[0]
      : undefined;
    table.innerHTML = tableHtml(s);
    for (const el of table.querySelectorAll("input")) el.disabled = false;
    part(root, "review").innerHTML = reviewHtml(s);
    part(root, "note").innerHTML = noteHtml(s);
    go.textContent = s.shown ? "Take a step" : "Show the corrections";
    if (at) table.querySelector<HTMLElement>(at)?.focus();
  };

  table.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    const { cell, less, more } = b.dataset;
    if (cell) {
      const had = s.picks.includes(cell);
      s = { ...s, picks: had ? s.picks.filter((p) => p !== cell) : [...s.picks, cell].slice(-2) };
    } else {
      const j = Number(less ?? more);
      const words: [number, number] = [...s.words];
      words[j] = Math.max(0, Math.min(MOST, words[j] + (less ? -1 : 1)));
      s = { ...s, words, shown: true, picks: [] };
    }
    draw();
  });
  table.addEventListener("change", (event) => {
    s = { ...s, truth: Number((event.target as HTMLInputElement).value), shown: true, picks: [] };
    draw();
  });
  go.addEventListener("click", () => {
    s = s.shown ? { ...step(s), picks: [] } : { ...s, shown: true };
    draw();
  });
  again.addEventListener("click", () => {
    s = start();
    draw();
  });

  go.disabled = again.disabled = false;
  root.dataset.live = "";
  draw();
  return {
    apply(state) {
      s = named(state);
      draw();
    },
  };
});
