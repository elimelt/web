import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { N, Q, SENT, parse, receive, word } from "./model.ts";
import { cells, heads, tally, verdict } from "./render.ts";

define("reed-solomon-line", (root) => {
  const grid = part(root, "grid");
  const buttons = [...grid.querySelectorAll<HTMLButtonElement>("button")];
  let received = parse(root.dataset.state!);
  let focus = buttons.findIndex((b) => b.tabIndex === 0);
  if (focus < 0) focus = 0;

  const draw = eachFrame(() => {
    const r = receive(received);
    cells(received, r).forEach((c, i) => {
      buttons[i].className = c.cls;
      buttons[i].setAttribute("aria-label", c.label);
      buttons[i].setAttribute("aria-pressed", String(c.pressed));
      buttons[i].tabIndex = i === focus ? 0 : -1;
    });
    part(root, "heads").innerHTML = heads(received);
    part(root, "tally").innerHTML = tally(r);
    part(root, "verdict").innerHTML = verdict(r);
  });

  grid.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    focus = buttons.indexOf(b);
    const x = Number(b.dataset.x);
    const y = Number(b.dataset.y);
    received[x] = received[x] === y ? null : y;
    draw();
  });
  grid.addEventListener("keydown", (event) => {
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ?? [0, 0];
    if (!dx && !dy) return;
    event.preventDefault();
    const x = (focus % N) + dx;
    const row = Math.floor(focus / N) + dy;
    if (x < 0 || x >= N || row < 0 || row >= Q) return;
    buttons[focus].tabIndex = -1;
    focus = row * N + x;
    buttons[focus].tabIndex = 0;
    buttons[focus].focus();
  });
  part(root, "reset").addEventListener("click", () => {
    received = word(SENT);
    draw();
  });
  enable(root);
  draw();
  return {
    apply(state) {
      received = parse(state);
      draw();
    },
  };
});
