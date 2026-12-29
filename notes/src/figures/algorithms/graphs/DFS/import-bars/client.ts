// Browser side: a menu in each file adds one import to it. The bars are kept
// and moved, so a module that ends up elsewhere is seen to go there.

import { define, part } from "#lib/figure.ts";
import { FILES, added, trace } from "./model.ts";
import { barStyle, chartHeight, linesHtml, readoutHtml } from "./render.ts";

define("dfs-import-bars", (root) => {
  const menus = [...root.querySelectorAll<HTMLSelectElement>("select")];

  const show = (state: string) => {
    const graph = added(state);
    const t = trace(graph ?? FILES);
    for (const menu of menus) {
      menu.disabled = false;
      menu.value = graph && [...menu.options].some((o) => o.value === state) ? state : "";
      menu.classList.toggle("ib-added", menu.value !== "");
    }
    for (const bar of root.querySelectorAll<HTMLElement>("[data-module]")) bar.setAttribute("style", barStyle(t, bar.dataset.module!));
    part(root, "chart").style.height = chartHeight(t);
    part(root, "lines").innerHTML = linesHtml(t);
    part(root, "readout").innerHTML = readoutHtml(t, graph ? state : "");
  };

  for (const menu of menus) menu.addEventListener("change", () => show(menu.value));
  show("");
  return { apply: show, target: () => part(root, "chart") };
});
