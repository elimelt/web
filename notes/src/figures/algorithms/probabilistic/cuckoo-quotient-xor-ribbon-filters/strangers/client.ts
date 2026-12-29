import { define } from "#lib/figure.ts";
import { rowsHtml } from "./render.ts";

define("filter-strangers", (root) => {
  // The first row uses the letters as the reader last solved them.
  document.addEventListener("filter-letters", (event) => {
    root.innerHTML = rowsHtml((event as CustomEvent<string>).detail);
  });
  return {};
});
