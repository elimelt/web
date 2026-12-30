// Browser side: a decision fills in the rest of its log.

import { define, enable, part } from "#lib/figure.ts";
import type { Choice, Log } from "./model.ts";
import { outcome, tableHtml } from "./render.ts";

define("pb-ping-log", (root) => {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[name="choice"]')];
  let last: Element | null = null;
  const choose = (state: string) => {
    const [log, choice] = state.split(":") as [Log, Choice];
    for (const b of buttons) if (b.value.startsWith(`${log}:`)) b.setAttribute("aria-pressed", String(b.value === state));
    part(root, `table-${log}`).innerHTML = tableHtml(log, choice);
    part(root, `said-${log}`).innerHTML = outcome(log, choice);
    last = root.querySelector(`[data-log="${log}"]`);
  };
  for (const b of buttons) b.addEventListener("click", () => choose(b.value));
  enable(root);
  return { apply: choose, target: () => last };
});
