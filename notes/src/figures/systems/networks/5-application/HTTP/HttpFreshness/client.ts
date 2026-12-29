// Browser side: the header line and the moment the price changes.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { day } from "./model.ts";
import { clock, dayHtml, keyHtml, sayHtml } from "./render.ts";

define("http-freshness", (root) => {
  const field = part<HTMLInputElement>(root, "field");
  const change = part<HTMLInputElement>(root, "change");
  const presets = [...root.querySelectorAll<HTMLButtonElement>('button[name="preset"]')];
  const draw = eachFrame(() => {
    const at = Number(change.value);
    const d = day(field.value, at);
    part(root, "day").innerHTML = dayHtml(d, at);
    part(root, "key").innerHTML = keyHtml(d);
    part(root, "say").innerHTML = sayHtml(d);
    change.setAttribute("aria-valuetext", clock(at));
    for (const b of presets) b.setAttribute("aria-pressed", String(b.value === field.value.trim()));
  });
  const set = (value: string) => {
    field.value = value;
    draw();
  };
  for (const b of presets) b.addEventListener("click", () => set(b.value));
  field.addEventListener("input", draw);
  change.addEventListener("input", draw);
  enable(root);
  return {
    // "no-cache", or "no-cache @ 720" with the minute of the change
    apply(state) {
      const [value, at] = state.split("@").map((x) => x.trim());
      change.value = at ?? "720";
      set(value);
    },
  };
});
