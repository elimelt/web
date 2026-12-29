// Browser side: arrows are clicked in turn to lay a path, which is pushed when
// it reaches t; dots are clicked to move them in or out of the wall.

import { define, enable, part } from "#lib/figure.ts";
import { DOTS, narrowest, next, push, reached, route, tip, value, visited, wall, type Step } from "./model.ts";
import { opening, pathNote, scaleHtml, sceneSvg, stuckNote, wallNote } from "./render.ts";

define("flow-squeeze", (root) => {
  const scene = part(root, "scene");
  const back = root.dataset.back === "true";
  const begin = (root.dataset.pushes ?? "").split(" ").filter(Boolean);
  let view = opening(begin, "", back);

  const draw = () => {
    const held = document.activeElement;
    const key = held instanceof Element && scene.contains(held) ? (["arrow", "dot"] as const).map((k) => held.getAttribute(`data-${k}`) && `[data-${k}="${held.getAttribute(`data-${k}`)}"]`).find(Boolean) : null;
    scene.innerHTML = sceneSvg(view, true);
    part(root, "scale").innerHTML = scaleHtml(view);
    part(root, "path").innerHTML = pathNote(view);
    part(root, "wall").innerHTML = wallNote(view);
    if (key) scene.querySelector<SVGElement>(key)?.focus();
  };
  const setWall = (inside: string[]) => {
    if (view.inside) view.tried = [...new Set([...view.tried, wall(view.flow, view.inside).limit])];
    view.inside = inside;
  };
  const send = (path: Step[]) => {
    const amount = narrowest(view.flow, path);
    view.flow = push(view.flow, path);
    view.path = [];
    if (back) {
      const got = reached(view.flow, true);
      view.inside = got.includes("t") ? null : got;
    }
    const names = visited(path).map((d) => `<i>${d}</i>`).join(" ");
    view.note = `${amount} more along ${names}. ${stuckNote(view.flow, back, view.inside)}`;
  };

  const onArrow = (i: number) => {
    const laid = view.path.findIndex((s) => s.i === i);
    if (laid >= 0) {
      view.path = view.path.slice(0, laid);
      return;
    }
    // An arrow that doesn't follow on may start a new path.
    let step = next(view.flow, view.path, back).find((s) => s.i === i);
    if (!step) {
      step = next(view.flow, [], back).find((s) => s.i === i);
      if (step) view.path = [];
    }
    if (!step) {
      if (!view.path.length) view.note = reached(view.flow, back).includes("t") ? "A path has to begin at <i>s</i>." : `Nothing more goes through. ${value(view.flow)} sent.`;
      return;
    }
    view.path = [...view.path, step];
    if (tip(view.path) === "t") send(view.path);
  };
  const onDot = (d: string) => {
    const inside = view.inside ?? ["s"];
    setWall(DOTS.filter((x) => (x === d ? !inside.includes(x) : inside.includes(x))));
    if (!view.path.length) view.note = stuckNote(view.flow, back, view.inside) || view.note;
  };
  const act = (event: Event) => {
    const el = (event.target as Element).closest<SVGElement>("[data-arrow], [data-dot]");
    if (!el) return false;
    if (el.dataset.dot) onDot(el.dataset.dot);
    else onArrow(Number(el.dataset.arrow));
    draw();
    return true;
  };

  enable(root);
  draw();
  scene.addEventListener("click", act);
  scene.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && act(event)) event.preventDefault();
  });
  part(root, "over").addEventListener("click", () => {
    view = opening(back ? begin : [], "", back);
    draw();
  });
  return {
    /** "sact sbdt / sb": the pushes from nothing, then the wall. "+sbdact" adds a push. "/ sb" moves only the wall. */
    apply(state) {
      const [pushes, walls] = state.split("/").map((x) => x.trim());
      if (pushes.startsWith("+")) {
        const path = route(pushes.slice(1));
        view = opening(begin, "", back);
        send(path);
      } else if (pushes) {
        const tried = view.tried;
        view = { ...opening(pushes.split(" "), walls ?? "", back), tried };
      } else {
        setWall(DOTS.filter((d) => walls.includes(d)));
        view.note = stuckNote(view.flow, back, view.inside) || view.note;
      }
      draw();
    },
  };
});
