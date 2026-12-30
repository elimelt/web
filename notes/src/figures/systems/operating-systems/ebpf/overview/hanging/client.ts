// Browser side: every holder in the drawing is a button that cuts or ties its
// strings; the state after each action comes from the model.

import { define, enable, part } from "#lib/figure.ts";
import { act, opening, start, type Action, type State } from "./model.ts";
import { command, drawing, readout } from "./render.ts";

/** States that phrases in the text ask for: the actions that lead there. */
const STATES: Record<string, Action[]> = {
  "program pinned": ["with link", "end"],
  "link pinned": ["with link", "link", "prog", "end"],
  netlink: ["with netlink", "end"],
  detached: ["with link", "link", "prog", "end", "detach"],
};

define("ebpf-hanging", (root) => {
  const draw = part(root, "draw");
  const read = part(root, "read");
  let state: State = opening();

  const show = (line: string) => {
    const next = document.createElement("div");
    next.innerHTML = drawing(state, true);
    const old = [...draw.children] as HTMLElement[];
    // Same pieces: change them where they stand, so a string fades and a box falls.
    if (old.length === next.children.length) {
      old.forEach((el, i) => {
        const to = next.children[i] as HTMLElement;
        if (el.className !== to.className) el.className = to.className;
        if (el.localName !== "button") return;
        if (el.innerHTML !== to.innerHTML) el.innerHTML = to.innerHTML;
        for (const name of ["aria-label", "aria-disabled"]) el.setAttribute(name, to.getAttribute(name)!);
      });
    } else draw.innerHTML = next.innerHTML;
    read.innerHTML = readout(state, line);
    for (const b of root.querySelectorAll(".eh-modes button")) b.setAttribute("aria-pressed", String(b.getAttribute("data-act") === `with ${state.how}`));
  };
  const run = (a: Action) => {
    const line = command(state, a);
    state = act(state, a);
    show(line);
  };

  enable(root);
  show(command(start("link"), "end"));
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[data-act]");
    if (b && b.getAttribute("aria-disabled") !== "true") run(b.dataset.act as Action);
  });
  return {
    apply(name) {
      for (const a of STATES[name] ?? []) run(a);
    },
  };
});
