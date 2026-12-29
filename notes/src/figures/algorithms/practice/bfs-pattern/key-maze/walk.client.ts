// Browser side: arrow keys, or a tap on a cell in a straight open line.

import { define, enable, part } from "#lib/figure.ts";
import { U } from "./draw.ts";
import { EXIT, WAYS, ahead, same, search, step, type Direction, type State } from "./model.ts";
import { FIRST, mazeSvg, statusHtml } from "./walk.ts";

define("key-maze", (root) => {
  const maze = part(root, "maze");
  const svg = root.querySelector("svg")!;
  const again = part<HTMLButtonElement>(root, "again");
  let route: State[] = [FIRST];
  const over = () => same(route.at(-1)!.cell, EXIT);

  const draw = () => {
    svg.innerHTML = mazeSvg(route);
    part(root, "status").innerHTML = statusHtml(route);
    again.disabled = route.length === 1;
    part(root, "how").style.visibility = over() ? "hidden" : "";
  };
  const restart = () => {
    route = [FIRST];
    draw();
    maze.focus({ preventScroll: true });
  };
  maze.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const way = /^Arrow(.+)$/.exec(event.key)?.[1].toLowerCase() as Direction | undefined;
    if (!way) return;
    event.preventDefault();
    const next = over() ? null : step(route.at(-1)!, way);
    if (next) {
      route.push(next);
      draw();
    }
  });
  svg.addEventListener("click", (event) => {
    if (over()) return;
    const box = svg.getBoundingClientRect();
    const scale = svg.viewBox.baseVal.width / box.width;
    const c = Math.floor(((event.clientX - box.left) * scale) / U + 0.5);
    const r = Math.floor(((event.clientY - box.top) * scale) / U + 0.5);
    for (const way of WAYS) {
      const line = ahead(route.at(-1)!, way);
      const to = line.findIndex((s) => same(s.cell, [r, c]));
      if (to < 0) continue;
      route.push(...line.slice(0, to + 1));
      draw();
      return;
    }
  });
  again.addEventListener("click", restart);
  maze.tabIndex = 0;
  enable(root);
  draw();
  return {
    apply(which) {
      route = which === "18" ? search("cell, key").route! : [FIRST];
      route = [...route];
      draw();
    },
  };
});
