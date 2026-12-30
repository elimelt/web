import { define, part } from "#lib/figure.ts";
import { START, keyOf, settingOf, type Setting } from "./model.ts";
import { fileHtml, plotHtml, wordsHtml } from "./render.ts";

define("quota-burst", (root) => {
  let now: Setting = START;
  const inputs = [...root.querySelectorAll<HTMLInputElement>("input")];
  const show = (next: Setting) => {
    now = next;
    for (const i of inputs) i.checked = i.value === (i.name === "qb-threads" ? String(now.threads) : now.limit);
    part(root, "file").innerHTML = fileHtml(now);
    part(root, "plot").innerHTML = plotHtml(now);
    part(root, "words").innerHTML = wordsHtml(now);
  };
  for (const f of root.querySelectorAll("fieldset")) f.disabled = false;
  root.addEventListener("change", (e) => {
    const { name, value } = e.target as HTMLInputElement;
    show(name === "qb-threads" ? { threads: Number(value), limit: now.limit } : { threads: now.threads, limit: value });
  });
  return {
    apply: (state) => {
      if (keyOf(now) !== state) show(settingOf(state));
    },
  };
});
