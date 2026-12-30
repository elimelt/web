// Browser side: pressing a part of the call changes it and marks the bytes that moved.
import { define } from "#lib/figure.ts";
import { carry, next, valid } from "./model.ts";
import { render } from "./render.ts";

define("seccomp-bytes", (root) => {
  const doors = root.dataset.doors!.split(" ");
  let before = root.dataset.was!;
  let state = root.dataset.now!;
  const show = (was: string, now: string, focus?: string) => {
    before = was;
    state = now;
    root.innerHTML = render(doors, was, now);
    if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };
  show(before, state);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    const { part, door } = b.dataset;
    if (part) show(state, next(state, Number(part)), `[data-part="${part}"]`);
    else if (door && door !== state.split("/")[0]) show(...carry(before, state, door), `[data-door="${door}"]`);
  });
  return {
    /** "before>after", as in "openat/notes/r>openat/shadow/r". */
    apply: (s) => {
      const [was, now] = s.split(">");
      if (valid(was) && valid(now)) show(was, now);
    },
  };
});
