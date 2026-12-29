// Browser side: a menu in each file adds one import to it. The bars are kept
// and moved, so a module that ends up elsewhere is seen to go there.

import { define, part } from "#lib/figure.ts";
import { FILES, added, trace } from "./model.ts";
import { barStyle, linesHtml, readoutHtml } from "./render.ts";

define("dfs-import-bars", (root) => {
  const menus = [...root.querySelectorAll<HTMLSelectElement>("select")];

  const show = (state: string) => {
    const graph = added(state);
    const t = trace(graph ?? FILES);
    for (const menu of menus) {
      menu.disabled = false;
      menu.value = graph && [...menu.options].some((o) => o.value === state) ? state : "";
      const chosen = menu.value !== "";
      menu.options[0].text = chosen ? "take it out" : "add…";
      menu.parentElement!.classList.toggle("ib-added", chosen);
      menu.previousElementSibling!.textContent = chosen ? menu.selectedOptions[0].text : "add…";
    }
    for (const bar of root.querySelectorAll<HTMLElement>("[data-module]")) bar.setAttribute("style", barStyle(t, bar.dataset.module!));
    part(root, "lines").innerHTML = linesHtml(t);
    part(root, "readout").innerHTML = readoutHtml(t, graph ? state : "");
  };

  for (const menu of menus) menu.addEventListener("change", () => show(menu.value));
  part(root, "readout").addEventListener("click", (event) => {
    const undo = (event.target as Element).closest<HTMLElement>("[data-undo]");
    if (!undo) return;
    const from = menus.find((menu) => menu.value === undo.dataset.undo);
    show("");
    from?.focus({ preventScroll: true });
  });
  show("");
  // The files show what was added, so bring all of it into view if it fits.
  return { apply: show, target: () => (root.offsetHeight < innerHeight ? root : part(root, "chart")) };
});
