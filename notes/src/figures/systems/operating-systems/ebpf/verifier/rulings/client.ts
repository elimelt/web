// Browser side: the reader rules on a program, then sees whether they were
// right and what the two kernels said.

import { define, enable, part } from "#lib/figure.ts";
import { keys, next } from "./model.ts";
import { FIRST, OPENING, cellHtml, linesHtml, scoreHtml, sheetHtml, verdictHtml, type Guesses } from "./render.ts";

define("verifier-rulings", (root) => {
  const guesses: Guesses = new Map(OPENING);
  let id = FIRST;
  const lines = part(root, "lines");
  const ask = part(root, "ask");
  const verdict = part(root, "verdict");
  const onward = part<HTMLButtonElement>(root, "next");
  const all = part<HTMLButtonElement>(root, "all");
  const sheet = part(root, "sheet");

  const cell = (which: string) => {
    const td = root.querySelector(`[data-cell="${which}"]`)!;
    const had = td.contains(document.activeElement);
    td.innerHTML = cellHtml(which, guesses.has(which), which === id);
    if (had) td.querySelector("button")!.focus();
  };
  const draw = () => {
    const open = guesses.has(id);
    lines.innerHTML = linesHtml(id, open);
    ask.hidden = open;
    verdict.innerHTML = open ? verdictHtml(id, guesses.get(id)!) : "";
    onward.hidden = !open || !next(new Set(guesses.keys()));
    all.hidden = guesses.size === keys.length;
    part(root, "score").innerHTML = scoreHtml(guesses);
  };
  const choose = (which: string) => {
    const before = id;
    id = which;
    cell(before);
    cell(id);
    draw();
  };
  const rule = (safe: boolean) => {
    guesses.set(id, safe);
    cell(id);
    draw();
    onward.focus({ preventScroll: true });
  };

  enable(root);
  sheet.innerHTML = sheetHtml(guesses, id);
  draw();
  sheet.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-id]");
    if (!b) return;
    choose(b.dataset.id!);
    // On a phone the program sits above the sheet and may be off screen.
    if (lines.getBoundingClientRect().top < 0) lines.scrollIntoView({ block: "start", behavior: "auto" });
  });
  part(root, "can").addEventListener("click", () => rule(false));
  part(root, "cannot").addEventListener("click", () => rule(true));
  onward.addEventListener("click", () => {
    const to = next(new Set(guesses.keys()));
    if (!to) return;
    choose(to);
    part(root, "can").focus({ preventScroll: true });
  });
  all.addEventListener("click", () => {
    for (const k of keys) if (!guesses.has(k)) guesses.set(k, null);
    sheet.innerHTML = sheetHtml(guesses, id);
    draw();
  });
  return {
    /** "1:mod16" opens that program with its answer. */
    apply(state) {
      if (!keys.includes(state)) return;
      if (!guesses.has(state)) guesses.set(state, null);
      choose(state);
    },
    target: () => root.querySelector(".vr-program"),
  };
});
