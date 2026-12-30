// Browser side: pressing a folder's rule changes it, and the recorded run under the new rules is shown.
import { define } from "#lib/figure.ts";
import { press, valid } from "./model.ts";
import { render } from "./render.ts";

define("landlock-tree", (root) => {
  let policy = root.dataset.policy!;
  const show = (p: string, focus?: string) => {
    policy = p;
    root.innerHTML = render(p);
    if (focus) root.querySelector<HTMLElement>(`[data-folder="${focus}"]`)?.focus({ preventScroll: true });
  };
  show(policy);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-folder]");
    if (b) show(press(policy, Number(b.dataset.folder)), b.dataset.folder);
  });
  return { apply: (p) => { if (valid(p)) show(p); } };
});
