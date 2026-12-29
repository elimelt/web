import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { receive, state } from "./model.ts";
import { groups, places, verdict } from "./render.ts";

define("errors-hamming", (root) => {
  const grid = part(root, "grid");
  const buttons = [...grid.querySelectorAll<HTMLButtonElement>("button")];
  const parity = part<HTMLInputElement>(root, "parity");
  let { flips } = state(root.dataset.state!);
  let focus = 1;

  const draw = eachFrame(() => {
    const r = receive(flips, parity.checked);
    places(r, flips, parity.checked).forEach((p, i) => {
      const b = buttons[i];
      b.className = p.cls;
      b.setAttribute("aria-label", p.label);
      b.setAttribute("aria-pressed", String(flips.has(i)));
      b.lastElementChild!.textContent = p.bit;
    });
    buttons[0].disabled = !parity.checked;
    part(root, "groups").innerHTML = groups(r);
    part(root, "verdict").innerHTML = verdict(r, flips, parity.checked);
  });
  const moveTo = (i: number) => {
    buttons[focus].tabIndex = -1;
    focus = i;
    buttons[i].tabIndex = 0;
  };

  grid.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("[data-i]");
    if (!b || b.disabled) return;
    const i = Number(b.dataset.i);
    moveTo(i);
    if (!flips.delete(i)) flips.add(i);
    draw();
  });
  grid.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[event.key];
    const to = focus + (step ?? 0);
    if (!step || to < 0 || to > 15 || buttons[to].disabled) return;
    event.preventDefault();
    moveTo(to);
    buttons[to].focus();
  });
  parity.addEventListener("change", () => {
    if (!parity.checked) {
      flips.delete(0);
      if (focus === 0) moveTo(1);
    }
    draw();
  });
  enable(root);
  draw();
  return {
    apply(name) {
      const s = state(name);
      flips = s.flips;
      parity.checked = s.parity;
      if (!s.parity && focus === 0) moveTo(1);
      draw();
    },
  };
});
