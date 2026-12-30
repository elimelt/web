// Pressing a state shows an order of events that passes through it; the boxes
// say who waits for whom, which takes states away.

import { define, enable } from "#lib/figure.ts";
import { SIZE, WAITS, bothDown, route, type State } from "./model.ts";
import { DRAWINGS, OPENING, drawing, verdictHtml, type Choice } from "./render.ts";

define("restart-grid", (root) => {
  const svgs = DRAWINGS.map((z) => ({ z, svg: root.querySelector<SVGSVGElement>(`.rg-${z.name}`)! }));
  const boxes = WAITS.map((w) => root.querySelector<HTMLInputElement>(`[name="${w.id}"]`)!);
  let now: Choice = { ...OPENING };

  const draw = (focus = false) => {
    for (const { z, svg } of svgs) {
      const had = focus && svg.contains(document.activeElement);
      svg.innerHTML = drawing(z, now);
      if (had) svg.querySelector<SVGElement>('[tabindex="0"]')?.focus();
    }
    root.querySelector('[data-part="verdict"]')!.innerHTML = verdictHtml(now);
  };
  const go = (at: State) => {
    if (at.some((k) => k < 0 || k > SIZE) || !route(now.rules, at)) return;
    now = { ...now, at };
    draw(true);
  };
  const rule = (rules: Choice["rules"]) => {
    // Stay where the reader was if that state is left and a run still passes it.
    now = { rules, at: route(rules, now.at) ? now.at : [0, 0] };
    draw();
  };

  for (const { svg } of svgs) {
    svg.addEventListener("click", (event) => {
      const s = (event.target as Element).closest<SVGElement>("[data-s]")?.dataset.s;
      if (s) go([Number(s[0]), Number(s[1])]);
    });
    svg.addEventListener("keydown", (event) => {
      const step = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1] }[event.key];
      if (!step) return;
      event.preventDefault();
      go([now.at[0] + step[0], now.at[1] + step[1]]);
    });
  }
  const chosen = () => WAITS.filter((_, i) => boxes[i].checked).map((w) => w.id);
  for (const b of boxes) b.addEventListener("change", () => rule(chosen()));
  enable(root);
  return {
    /** "12": press that state (A's events, then B's); names of messages set the boxes. */
    apply(state) {
      WAITS.forEach((w, i) => (boxes[i].checked = state.includes(w.id)));
      const rules = chosen();
      const s = state.match(/\b(\d)(\d)\b/);
      const lit = s ? ([Number(s[1]), Number(s[2])] as State) : (route(rules)?.find(bothDown) ?? [0, 0]);
      now = { rules, at: lit as State };
      draw();
    },
  };
});
