// Browser side: the reader's own points, by click, touch or keyboard, and new sets from the programs.

import { define, enable, part } from "#lib/figure.ts";
import { HEIGHT, POINTS, WIDTH, byChance, cells, keptApart, tally, type Point } from "./model.ts";
import { START, dots, empties, summary, width } from "./render.ts";

define("pb-scatter", (root) => {
  const pane = part(root, "pane");
  const own = part<HTMLButtonElement>(root, "own");
  const text = (name: string, s: string) => (part(root, name).textContent = s);
  const seeds = { ...START };
  let points: Point[] = keptApart(START.apart);
  let mine = false;
  let aim: [number, number] = [WIDTH / 2, HEIGHT / 2];

  const show = (side: "left" | "right", set: readonly Point[]) => {
    const held = cells(set);
    part(root, `${side}-dots`).setAttribute("d", dots(set));
    part(root, `${side}-empty`).setAttribute("d", empties(held));
    part(root, `${side}-sum`).innerHTML = summary(held);
    tally(held).forEach((n, i) => {
      part(root, `${side}-bar-${i}`).style.width = width(n);
      text(`${side}-count-${i}`, `${n}`);
    });
  };
  /** The grid, the other rectangle and the counts are hidden until all are placed, so that they don't influence the choice of spots. */
  const left = () => {
    const placing = mine && points.length < POINTS;
    root.classList.toggle("ps-placing", placing);
    show("left", points);
    if (placing) text("left-sum", points.length ? `${points.length} placed, ${POINTS - points.length} left` : `Click or tap ${POINTS} places`);
    text("title", mine ? "Placed by you" : "Kept apart by a program");
    text("key", mine ? "by you" : "kept apart");
    own.textContent = !mine ? `Place ${POINTS} yourself` : placing ? "Remove the last point" : "Clear your points";
    own.disabled = placing && !points.length;
  };
  const place = (x: number, y: number) => {
    if (!mine || points.length >= POINTS) {
      // A finished set of the reader's own stays until they ask for a new one.
      if (mine) return;
      mine = true;
      points = [];
    }
    points = [...points, [Math.min(WIDTH, Math.max(0, x)), Math.min(HEIGHT, Math.max(0, y))]];
    left();
  };
  const cross = () => part(root, "aim").setAttribute("d", `M${aim[0] - 14} ${aim[1]}h28M${aim[0]} ${aim[1] - 14}v28`);

  enable(root);
  pane.tabIndex = 0;
  pane.setAttribute("role", "application");
  pane.setAttribute("aria-label", `Rectangle for ${POINTS} points of your own. Arrow keys move the cross, Enter puts a point down.`);
  cross();
  pane.addEventListener("click", (e) => {
    const box = pane.getBoundingClientRect();
    place(((e.clientX - box.left) / box.width) * WIDTH, ((e.clientY - box.top) / box.height) * HEIGHT);
  });
  pane.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 80 : 20;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (move) {
      aim = [Math.min(WIDTH - 10, Math.max(10, aim[0] + move[0])), Math.min(HEIGHT - 10, Math.max(10, aim[1] + move[1]))];
      cross();
    } else if (e.key === "Enter" || e.key === " ") place(...aim);
    else return;
    e.preventDefault();
  });
  own.addEventListener("click", () => {
    if (mine && points.length && points.length < POINTS) points = points.slice(0, -1);
    else {
      mine = true;
      points = [];
      // From the keyboard, the next key should move the cross.
      pane.focus({ preventScroll: true });
    }
    left();
  });
  part(root, "apart").addEventListener("click", () => {
    mine = false;
    points = keptApart(++seeds.apart);
    left();
  });
  part(root, "chance").addEventListener("click", () => show("right", byChance(++seeds.chance)));
  return {};
});
