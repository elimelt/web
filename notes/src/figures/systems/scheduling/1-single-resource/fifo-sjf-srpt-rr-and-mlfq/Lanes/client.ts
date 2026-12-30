// Browser side: press a waiting cell to run that job there, or pick a rank.

import { define, enable, part } from "#lib/figure.ts";
import { pull, run, type Policy, type SetName, type Slots } from "./model.ts";
import { axis, byline, crowd, jobsOf, lanes, list, total, type ListName } from "./render.ts";

define("policy-lanes", (root) => {
  const home = { set: root.dataset.set as SetName, policy: root.dataset.policy as Policy };
  const name = root.dataset.list as ListName | undefined;
  let set = home.set;
  let policy: Policy | null = home.policy;
  let slots: Slots = run(jobsOf(set), home.policy);
  const seen = new Set<Policy>([home.policy]);
  const equal = root.querySelector<HTMLInputElement>('[name="equal"]');
  const reset = root.querySelector<HTMLElement>('[data-part="reset"]');

  const draw = () => {
    part(root, "total").innerHTML = total(set, slots, name || !policy ? byline(policy) : "In this order");
    part(root, "lanes").innerHTML = lanes(set, slots, name === "guess");
    part(root, "axis").innerHTML = axis(slots.length);
    if (reset) reset.hidden = !!policy;
    if (!name) return;
    part(root, "crowd").innerHTML = crowd(set, slots);
    const box = part(root, "list");
    const held = (document.activeElement as HTMLElement | null)?.dataset.policy;
    box.querySelectorAll(".ln-pick").forEach((b) => b.remove());
    box.insertAdjacentHTML("beforeend", list(name, set, policy, (p) => set === "equal" || name === "guess" || seen.has(p)));
    if (held) box.querySelector<HTMLElement>(`[data-policy="${held}"]`)?.focus();
  };
  const pick = (p: Policy) => {
    policy = p;
    seen.add(p);
    slots = run(jobsOf(set), p);
    draw();
  };

  enable(root);
  draw();
  root.addEventListener("click", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("button");
    if (!el) return;
    if (el === reset) {
      pick(home.policy);
      part(root, "lanes").querySelector<HTMLElement>("button")?.focus();
    } else if (el.dataset.policy) {
      el.focus();
      pick(el.dataset.policy as Policy);
    } else if (el.dataset.j) {
      const j = el.dataset.j;
      slots = pull(slots, Number(j), Number(el.dataset.t));
      policy = null;
      draw();
      const next = root.querySelector<HTMLElement>(`.ln-wait[data-j="${j}"]`) ?? root.querySelector<HTMLElement>(".ln-wait");
      next?.focus({ preventScroll: true });
    }
  });
  // Arrow keys move between the seconds in which some job waits.
  root.addEventListener("keydown", (event) => {
    const at = (event.target as HTMLElement).dataset;
    if (!at.j || !event.key.startsWith("Arrow")) return;
    event.preventDefault();
    const all = [...root.querySelectorAll<HTMLElement>(".ln-wait")];
    const side = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
    const j = Number(at.j);
    const t = Number(at.t);
    const next =
      event.key === "ArrowLeft" || event.key === "ArrowRight"
        ? all[all.indexOf(event.target as HTMLElement) + side]
        : all
            .filter((b) => (Number(b.dataset.j) - j) * side > 0)
            .sort((a, b) => (Number(a.dataset.j) - Number(b.dataset.j)) * side || Math.abs(Number(a.dataset.t) - t) - Math.abs(Number(b.dataset.t) - t))[0];
    next?.focus();
  });
  equal?.addEventListener("change", () => {
    set = equal.checked ? "equal" : home.set;
    pick(policy ?? home.policy);
  });
  return {
    /** A policy, or "equal FB": the same with every job 3 s long. */
    apply(state) {
      const p = state.split(" ").at(-1) as Policy;
      set = state.startsWith("equal ") ? "equal" : home.set;
      if (equal) equal.checked = set === "equal";
      pick(p);
    },
  };
});
