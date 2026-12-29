// Browser side: a click on a family picks it, a click on a marriage claims it.

import { define, part } from "#lib/figure.ts";
import { STATES, missed, same, sentence, toggleClaim, togglePick, type State } from "./model.ts";
import { LAYOUTS, claimLabel, fills, numbers, pickLabel, scale } from "./render.ts";

define("florence-map", (root) => {
  let s: State = STATES.opening;
  const maps = LAYOUTS.map((l) => ({ l, svg: root.querySelector<SVGElement>(`.fl-${l.name}`)! }));

  const draw = (last = -1, gave = 0) => {
    const out = missed(s.picked);
    for (const { l, svg } of maps) {
      svg.querySelector('[data-part="fills"]')!.innerHTML = fills(l, s);
      svg.querySelector('[data-part="marks"]')!.innerHTML = numbers(l, s);
      for (const el of svg.querySelectorAll<SVGElement>("[data-family]")) {
        const on = s.picked.includes(el.dataset.family!);
        el.classList.toggle("fl-picked", on);
        el.setAttribute("aria-pressed", String(on));
        el.setAttribute("aria-label", pickLabel(s, el.dataset.family!));
      }
      for (const el of svg.querySelectorAll<SVGElement>("[data-tie]")) {
        const i = Number(el.dataset.tie);
        el.classList.toggle("fl-claimed", s.claims.includes(i));
        el.classList.toggle("fl-missed", out.includes(i));
        el.setAttribute("aria-pressed", String(s.claims.includes(i)));
        el.setAttribute("aria-label", claimLabel(s, i));
      }
    }
    part(root, "reset").setAttribute("aria-disabled", String(same(s, STATES.opening)));
    part(root, "scale").innerHTML = scale(s);
    part(root, "say").textContent = sentence(s, last, gave);
  };

  const press = (el: SVGElement) => {
    if (el.dataset.family) {
      s = { ...s, picked: togglePick(s.picked, el.dataset.family) };
      return draw();
    }
    const i = Number(el.dataset.tie);
    const claims = toggleClaim(s.claims, i);
    const on = claims.includes(i);
    const gave = on ? s.claims.length + 1 - claims.length : 0;
    s = { ...s, claims };
    draw(on ? i : -1, gave);
  };
  const button = (event: Event) => (event.target as Element).closest<SVGElement>("[data-family], [data-tie]");

  root.addEventListener("click", (event) => {
    const el = button(event);
    if (el) press(el);
  });
  part(root, "reset").addEventListener("click", () => {
    s = STATES.opening;
    draw();
  });
  // One tab stop for the marriages and one for the families; arrows move within.
  root.addEventListener("keydown", (event) => {
    const el = button(event);
    if (!el) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      return press(el);
    }
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const all = [...el.parentElement!.children] as SVGElement[];
    const next = all[(all.indexOf(el) + step + all.length) % all.length];
    el.setAttribute("tabindex", "-1");
    next.setAttribute("tabindex", "0");
    next.focus();
  });
  return {
    apply(state) {
      if (!STATES[state]) return;
      s = STATES[state];
      draw();
    },
  };
});
