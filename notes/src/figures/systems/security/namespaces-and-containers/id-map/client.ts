// Browser side: the map is checked as it is typed, and both listings follow.
import { define, eachFrame, enable, part } from "#lib/figure.ts";
import type { Writer } from "./model.ts";
import { draw } from "./render.ts";

define("ns-map", (root) => {
  const text = part<HTMLTextAreaElement>(root, "map");
  const writers = [...root.querySelectorAll<HTMLInputElement>('input[name="writer"]')];
  const show = () => {
    const d = draw(text.value, writers.find((w) => w.checked)!.value as Writer);
    part(root, "rows").innerHTML = d.rows;
    part(root, "status").innerHTML = d.status;
    text.setAttribute("aria-invalid", String(!d.ok));
  };
  text.addEventListener("input", eachFrame(show));
  for (const w of writers) w.addEventListener("change", show);
  enable(root);
  show();
  return {
    // "root: 0 1000 1, 1 100000 65536"
    apply: (state) => {
      const [who, map] = state.split(": ");
      for (const w of writers) w.checked = w.value === who;
      text.value = map.replaceAll(", ", "\n");
      show();
    },
  };
});
