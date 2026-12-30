// Browser side: a bet uncovers its answer, once.

import { define, enable, part } from "#lib/figure.ts";
import { CLAIMS, tally, type Bet } from "./render.ts";

define("which-search", (root) => {
  let right = 0;
  let made = 0;
  root.classList.add("ws-live");
  enable(root);
  const answer = (li: HTMLElement, bet?: Bet) => {
    if (li.classList.contains("ws-open")) return;
    const { winner } = CLAIMS[Number(li.dataset.claim)];
    li.classList.add("ws-open");
    for (const b of li.querySelectorAll<HTMLButtonElement>("button")) {
      b.disabled = true;
      b.setAttribute("aria-pressed", String(b.value === bet));
      if (b.value === winner) b.classList.add("ws-won");
    }
    if (!bet) return;
    made++;
    if (bet === winner) right++;
    part<HTMLOutputElement>(root, "tally").value = tally(right, made);
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="bet"]');
    if (b && !b.disabled) answer(b.closest("li")!, b.value as Bet);
  });
  return {
    apply(which) {
      for (const li of root.querySelectorAll<HTMLElement>("li")) if (which === "all" || which === li.dataset.claim) answer(li);
    },
  };
});
