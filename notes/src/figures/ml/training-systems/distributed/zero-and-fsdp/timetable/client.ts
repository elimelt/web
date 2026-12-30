// Browser side: three choices, one redraw.

import { define, enable, part } from "#lib/figure.ts";
import { START, parse, type Setting } from "./model.ts";
import { rows, verdict } from "./render.ts";

define("fsdp-timetable", (root) => {
  const chart = part(root, "chart");
  const text = part(root, "verdict");
  let now: Setting = START;
  const radio = (name: string, value: string) =>
    root.querySelector<HTMLInputElement>(`input[name="ft-${name}"][value="${value}"]`)!;
  const show = (next: Setting) => {
    now = next;
    radio("lead", String(now.lead)).checked = true;
    radio("gather", String(now.gather)).checked = true;
    radio("keep", now.keep ? "keep" : "drop").checked = true;
    chart.innerHTML = rows(now);
    text.innerHTML = verdict(now);
  };
  enable(root);
  show(START);
  root.addEventListener("change", (e) => {
    const { name, value } = e.target as HTMLInputElement;
    show(parse(name === "ft-keep" ? value : `${name.slice(3)} ${value}`, now));
  });
  return { apply: (state) => show(parse(state, now)), target: () => text };
});
