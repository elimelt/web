// Browser side: turns every row face down, and turns one over when its pile is
// picked. The answers are the build's; nothing is decided here.

import { define, enable, part } from "#lib/figure.ts";

define("twelve-instructions", (root) => {
  const rows = [...root.querySelectorAll<HTMLElement>("[data-case]")];
  const tally = part(root, "tally");
  const all = part<HTMLButtonElement>(root, "all");
  const answers = new Map(rows.map((r) => [r, r.querySelector(".tw-result")!.innerHTML]));
  const guess = new Map<HTMLElement, string>();

  const turn = (row: HTMLElement, open: boolean) => {
    row.classList.toggle("tw-open", open);
    // Put in on the turn, so that a screen reader says it and a search can't find it before.
    row.querySelector(".tw-result")!.innerHTML = open ? answers.get(row)! : "";
    for (const b of row.querySelectorAll("button")) {
      const truth = open && b.value === row.dataset.truth;
      const mine = guess.get(row) === b.value;
      b.classList.toggle("tw-truth", truth);
      b.classList.toggle("tw-mine", mine);
      b.setAttribute("aria-pressed", String(mine));
      b.setAttribute("aria-disabled", String(open));
      if (truth) b.setAttribute("aria-label", `${b.value}, the answer`);
    }
  };
  const count = () => {
    const right = [...guess].filter(([row, g]) => g === row.dataset.truth).length;
    const left = rows.filter((r) => !r.classList.contains("tw-open")).length;
    tally.textContent = guess.size ? `${right} of ${guess.size} guessed right${left ? `, ${left} to go` : ""}.` : left ? "Pick a pile for each." : "";
    all.hidden = !left;
  };

  enable(root);
  rows.forEach((r) => turn(r, false));
  count();
  root.classList.add("tw-ready");

  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    if (b === all) rows.forEach((r) => turn(r, true));
    else {
      const row = b.closest<HTMLElement>("[data-case]")!;
      if (row.classList.contains("tw-open")) return;
      guess.set(row, b.value);
      turn(row, true);
    }
    count();
  });

  let last: HTMLElement | undefined;
  return {
    apply(id) {
      last?.classList.remove("tw-lit");
      last = rows.find((r) => r.dataset.case === id);
      if (!last) return;
      last.classList.add("tw-lit");
      turn(last, true);
      count();
    },
    target: () => last ?? null,
  };
});
