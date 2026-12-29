// Browser side: hides the answers, then shows one for each guess.

import { define } from "#lib/figure.ts";
import { GUESSES, length } from "./model.ts";

define("five-programs", (root) => {
  let shown: HTMLElement | null = null;

  const open = (row: HTMLElement, guess?: string) => {
    shown = row;
    row.toggleAttribute("data-open", true);
    const right = row.dataset.right!;
    for (const b of row.querySelectorAll<HTMLButtonElement>("button")) {
      b.setAttribute("aria-pressed", String(b.value === guess));
      b.classList.toggle("fp-right", b.value === right);
    }
    const said = GUESSES.find((g) => g.id === guess);
    const mark = row.querySelector<HTMLElement>(".fp-guess")!;
    mark.hidden = !said || guess === right;
    if (said) {
      const width = length(said.factor(Number(row.dataset.atN)));
      mark.style.width = `${width}%`;
      mark.classList.toggle("fp-beyond", width === 100);
    }
    const count = row.querySelectorAll(".fp-count")[1].textContent;
    const wrong = said && guess !== right ? `, not ${said.label}` : "";
    row.querySelector(".fp-said")!.textContent = `${count} steps${wrong}. ${row.querySelector(".fp-why")!.textContent}`;
  };

  for (const row of root.querySelectorAll<HTMLElement>(".fp-row")) row.removeAttribute("data-open");
  root.dataset.live = "";
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>(".fp-pick button");
    if (b) open(b.closest<HTMLElement>(".fp-row")!, b.value);
  });
  return {
    apply(name) {
      const row = root.querySelector<HTMLElement>(`[data-program="${name}"]`);
      // A row the reader has answered keeps the answer they gave.
      if (row && !row.hasAttribute("data-open")) open(row);
      else shown = row;
    },
    target: () => shown,
  };
});
