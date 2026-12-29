// Browser side: the dial and the four rules. A line is drawn as far as the
// reader has turned the dial with that rule, and stays when they pick another.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { MODES, STEPS, at, rateAt, stepAt, type Mode } from "./model.ts";
import { FIRST, H, SHORT, curve, dots, facts, got, round, rows, say, shares, x, W, y } from "./render.ts";

define("irq-receiver", (root) => {
  const dial = part<HTMLInputElement>(root, "rate");
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-mode]")];
  const find = (name: string): Element => root.querySelector(`[data-part="${name}"]`)!;
  let mode: Mode = FIRST.mode;
  /** How far each rule's line has been drawn. */
  const seen: Partial<Record<Mode, number>> = { [mode]: FIRST.step };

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
    const old = MODES.filter((m) => m !== mode && seen[m] !== undefined);
    find("old").innerHTML = old.map((m) => `<path class="iq-old" d="${curve(m, seen[m]!)}"/>`).join("");
    find("names").innerHTML = old
      .map((m) => `<span class="${got(at(m, seen[m]!)) < 1e5 ? "iq-right" : "iq-under"}" style="left:${(x(seen[m]!) / W) * 100}%;top:${(y(got(at(m, seen[m]!))) / H) * 100}%">${SHORT[m]}</span>`)
      .join("");
    find("dots").innerHTML = dots(mode, seen[mode]!);
    part(root, "real").hidden = !dots(mode, STEPS);
    const here = part(root, "here");
    here.style.left = `${(step / STEPS) * 100}%`;
    here.style.top = `${(y(got(r)) / H) * 100}%`;
    find("rows").innerHTML = rows(r.spans);
    find("shares").querySelectorAll("b").forEach((b, i) => (b.textContent = shares(r)[i]));
    find("facts").querySelectorAll("dd").forEach((d, i) => (d.textContent = facts(r)[i]));
    find("say").textContent = say(step, r);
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
    const m = MODES[(MODES.indexOf(mode) + by + MODES.length) % MODES.length];
    buttons.find((b) => b.dataset.mode === m)!.focus();
    pick(m);
  });
  enable(root);
  draw();
  return {
    /** "poll 400000": a rule and a rate. */
    apply(state) {
      const [m, rate] = state.split(" ");
      mode = m as Mode;
      dial.value = String(stepAt(Number(rate)));
      draw();
    },
  };
});
