// Browser side: the size of the program and the place for its pages.

import { define, enable, part } from "#lib/figure.ts";
import { type Place, parse, START, type State } from "./model.ts";
import { barsHtml, label, movesHtml } from "./render.ts";

define("who-leaves", (root) => {
  const idle = part<HTMLInputElement>(root, "idle");
  const busy = part<HTMLInputElement>(root, "busy");
  const random = part<HTMLInputElement>(root, "random");
  const places = [...root.querySelectorAll<HTMLInputElement>('input[name="place"]')];
  const show = (s: State) => {
    for (const p of places) p.checked = p.value === s.place;
    idle.value = String(s.idle);
    busy.value = String(s.busy);
    random.checked = s.random;
    part(root, "idle-out").textContent = `${s.idle} MB`;
    part(root, "busy-out").textContent = `${s.busy} MB`;
    const bars = part(root, "bars");
    bars.innerHTML = barsHtml(s);
    bars.setAttribute("aria-label", label(s));
    part(root, "moves").innerHTML = movesHtml(s);
  };
  const read = (): State => ({ place: places.find((p) => p.checked)!.value as Place, idle: Number(idle.value), busy: Number(busy.value), random: random.checked });
  enable(root);
  show(START);
  root.addEventListener("input", () => show(read()));
  return { apply: (state) => show(parse(state)), target: () => part(root, "bars") };
});
