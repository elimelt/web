// Browser side: pick a vertex or a line, in the drawing, the lists or the table.

import { define, part } from "#lib/figure.ts";
import { START, mark, parse, type Pick } from "./model.ts";
import { caption } from "./render.ts";

define("one-graph", (root) => {
  const show = (pick: Pick) => {
    for (const el of root.querySelectorAll<HTMLElement>("[data-at]")) {
      const kind = mark(pick, Number(el.dataset.at), Number(el.dataset.to));
      el.classList.toggle("og-own", kind === "own");
      el.classList.toggle("og-other", kind === "other");
    }
    const vertex = pick.length === 1 ? `${pick[0]}` : "";
    for (const el of root.querySelectorAll<HTMLElement>("[data-row]")) el.classList.toggle("og-on", el.dataset.row === vertex);
    for (const el of root.querySelectorAll<HTMLElement>("[data-pick]")) {
      const on = el.dataset.pick === pick.join("-");
      el.setAttribute("aria-pressed", `${on}`);
      if (el.matches(".og-dot")) el.classList.toggle("og-on", on);
    }
    part(root, "caption").innerHTML = caption(pick);
  };
  const act = (event: Event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-pick], .og-entry, .og-one, [data-row]");
    if (!el) return false;
    const pick = parse(el.dataset.pick ?? el.dataset.row ?? `${el.dataset.at}-${el.dataset.to}`);
    if (pick) show(pick);
    return !!pick;
  };
  for (const el of root.querySelectorAll("[data-pick]")) {
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
  }
  root.classList.add("og-live");
  show(START);
  root.addEventListener("click", act);
  root.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && act(event)) event.preventDefault();
  });
  return {
    apply(state) {
      const pick = parse(state);
      if (pick) show(pick);
    },
  };
});
