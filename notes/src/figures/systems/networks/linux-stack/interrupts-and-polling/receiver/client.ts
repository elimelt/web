// Browser side: the dial and the rules. A line is drawn as far as the reader
// has turned the dial with that rule, and whole once they have picked another.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { STEPS, at, rateAt, type Mode } from "./model.ts";
import { H, curve, dots, got, names, olds, places, read, round, rows, say, shares, table, y } from "./render.ts";

define("irq-receiver", (root) => {
  const dial = part<HTMLInputElement>(root, "rate");
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-mode]")];
  const modes = buttons.map((b) => b.dataset.mode as Mode);
  const find = (name: string): Element => root.querySelector(`[data-part="${name}"]`)!;
  let mode = buttons.find((b) => b.getAttribute("aria-checked") === "true")!.dataset.mode as Mode;
  /** How far each rule's line has been drawn. */
  const seen: Partial<Record<Mode, number>> = {};

  const draw = () => {
    const step = Number(dial.value);
    const r = at(mode, step);
    seen[mode] = Math.max(seen[mode] ?? 0, step);
    for (const b of buttons) {
      const on = b.dataset.mode === mode;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    }
    find("line").setAttribute("d", curve(mode, seen[mode]!));
    const old = modes.filter((m) => m !== mode && seen[m] !== undefined);
    find("old").innerHTML = olds(old);
    find("names").innerHTML = names(old);
    find("dots").innerHTML = dots(mode, seen[mode]!);
    part(root, "real").hidden = !dots(mode, STEPS);
    const here = part(root, "here");
    here.style.left = `${(step / STEPS) * 100}%`;
    here.style.top = `${(y(got(mode, step)) / H) * 100}%`;
    find("rows").innerHTML = rows(r.spans);
    find("shares").querySelectorAll("b").forEach((b, i) => (b.textContent = shares(r)[i]));
    find("places").innerHTML = places(mode, step);
    find("table").innerHTML = table(mode, step);
    find("say").textContent = say(mode, step);
    dial.setAttribute("aria-valuetext", `${round(rateAt(step))} packets a second`);
  };
  const soon = eachFrame(draw);
  const pick = (m: Mode) => {
    mode = m;
    soon();
  };

  dial.addEventListener("input", soon);
  part(root, "modes").addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-mode]");
    if (b) pick(b.dataset.mode as Mode);
  });
  part(root, "modes").addEventListener("keydown", (event) => {
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const m = modes[(modes.indexOf(mode) + by + modes.length) % modes.length];
    buttons.find((b) => b.dataset.mode === m)!.focus();
    pick(m);
  });
  enable(root);
  draw();
  return {
    /** "poll 400000": a rule and a rate. */
    apply(state) {
      const next = read(state);
      mode = next.mode;
      dial.value = String(next.step);
      draw();
    },
  };
});
