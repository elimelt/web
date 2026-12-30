// Browser side: the answers are taken away, and come back one by one as the
// reader calls each gap work or waiting.

import { define, part } from "#lib/figure.ts";
import { GAPS, asked, type Kind } from "./model.ts";
import { answerHtml, askHtml, sumHtml } from "./render.ts";

define("pod-start-log", (root) => {
  const sum = part(root, "sum");
  const all = part<HTMLButtonElement>(root, "all");
  const gap = (i: number) => root.querySelector<HTMLElement>(`[data-gap="${i}"]`)!;
  const answer = (i: number) => part(gap(i), "answer");
  let right = 0;
  let open = asked();

  const reveal = (i: number, said?: Kind) => {
    if (!open.includes(i)) return;
    open = open.filter((o) => o !== i);
    if (said === GAPS[i].kind) right++;
    gap(i).dataset.kind = GAPS[i].kind;
    answer(i).innerHTML = answerHtml(i, said);
    if (said) {
      // Keep keyboard readers going: on to the next open question.
      const next = open.find((o) => o > i) ?? open[0];
      if (next !== undefined) gap(next).querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
      else sum.focus({ preventScroll: true });
    }
    all.hidden = !open.length;
    sum.innerHTML = open.length ? `${open.length} left` : `${sumHtml()}${said ? ` You called ${right} of ${asked().length} right.` : ""}`;
  };

  for (const i of open) {
    gap(i).dataset.kind = "open";
    answer(i).innerHTML = askHtml(i);
  }
  sum.textContent = "Is each gap work or waiting?";
  all.hidden = false;
  root.addEventListener("click", (event) => {
    const said = (event.target as Element).closest<HTMLElement>("[data-say]");
    if (said) reveal(Number(said.closest<HTMLElement>("[data-gap]")!.dataset.gap), said.dataset.say as Kind);
  });
  all.addEventListener("click", () => {
    for (const i of open) reveal(i);
  });
  return {
    apply(state) {
      if (state === "all") for (const i of open) reveal(i);
    },
  };
});
