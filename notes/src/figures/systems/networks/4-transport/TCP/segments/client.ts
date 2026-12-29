// Browser side: picking a line, with a click or the arrow keys, says what it
// means and marks the lines tied to it. Picked losses stay struck out.

import { define, part } from "#lib/figure.ts";
import { FACTS, LOST, ROWS } from "./model.ts";
import { explain, ties } from "./render.ts";

define("tcp-segments", (root) => {
  const list = part(root, "rows");
  const say = part(root, "say");
  const rows = [...list.querySelectorAll<HTMLElement>("[data-row]")];
  let at = -1;

  const pick = (i: number) => {
    at = Math.max(0, Math.min(ROWS.length - 1, i));
    const t = ties(at);
    rows.forEach((el, k) => {
      el.setAttribute("aria-selected", String(k === at));
      el.classList.toggle("ts-tied", t.has(k));
      el.querySelector(".ts-tie")!.textContent = t.get(k) ?? "";
    });
    if (FACTS[at].lost) rows[at].classList.add("ts-lost");
    const found = LOST.filter((k) => rows[k].classList.contains("ts-lost")).length;
    say.innerHTML = `<b class="ts-at">${at + 1}</b> ${explain(at)}${FACTS[at].lost ? ` <span class="ts-found">${found === LOST.length ? "That's both." : "One more to find."}</span>` : ""}`;
    list.setAttribute("aria-activedescendant", rows[at].id);
  };

  list.tabIndex = 0;
  list.addEventListener("click", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-row]");
    if (el) pick(Number(el.dataset.row));
  });
  list.addEventListener("keydown", (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10, Home: -ROWS.length, End: ROWS.length }[event.key];
    if (!step) return;
    event.preventDefault();
    pick(at + step);
    rows[at].scrollIntoView({ block: "nearest" });
  });
  return {
    /** A line's number, as printed. */
    apply: (line) => pick(Number(line) - 1),
    target: () => rows[at],
  };
});
