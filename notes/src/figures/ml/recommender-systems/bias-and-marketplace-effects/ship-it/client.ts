// Browser side: call it, see the truth, take the next log.

import { define, enable, part } from "#lib/figure.ts";
import { FIRST, grade, round, type Call, type Grade } from "./model.ts";
import { BUTTONS, NEXT, boardHtml, recordHtml } from "./render.ts";

define("ship-it", (root) => {
  const eps = part<HTMLSelectElement>(root, "eps");
  const rows = part<HTMLSelectElement>(root, "rows");
  const board = part(root, "board");
  const calls = part(root, "calls");
  const record = part(root, "record");
  let seed = FIRST;
  let grades: Grade[] = [];
  let current = round(seed, Number(eps.value), Number(rows.value));

  const ask = () => {
    current = round(seed, Number(eps.value), Number(rows.value));
    board.innerHTML = boardHtml(current, false);
    calls.innerHTML = BUTTONS;
    enable(calls);
  };
  const answer = (call: Call) => {
    const g = grade(current, call);
    grades.push(g);
    board.innerHTML = boardHtml(current, true, call, g);
    calls.innerHTML = NEXT;
    record.innerHTML = recordHtml(grades);
    calls.querySelector("button")!.focus({ preventScroll: true });
  };

  eps.disabled = rows.disabled = false;
  enable(root);
  calls.addEventListener("click", (event) => {
    const b = (event.target as Element).closest("button");
    if (b?.name === "call") answer(b.value as Call);
    if (b?.name === "next") {
      seed++;
      ask();
      calls.querySelector("button")!.focus({ preventScroll: true });
    }
  });
  for (const s of [eps, rows]) {
    s.addEventListener("change", () => {
      grades = [];
      record.innerHTML = "";
      seed++;
      ask();
    });
  }
  return {
    /** "0.01 5000": a new log at that rate and length. */
    apply(state) {
      [eps.value, rows.value] = state.split(" ");
      grades = [];
      record.innerHTML = "";
      seed++;
      ask();
    },
  };
});
