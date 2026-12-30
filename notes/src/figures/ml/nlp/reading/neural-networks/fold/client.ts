// Drag a line by its number to move it, or by its arrow to turn it.

import { define, eachFrame, part } from "#lib/figure.ts";
import { REACH, STATES, judge, type Units } from "./model.ts";
import { after, before, formulas, S, say, toInput } from "./render.ts";

define("nn-fold", (root) => {
  const left = part(root, "before");
  const copy = (s: string) => STATES[s].map((u) => ({ ...u })) as Units;
  let us = copy("start");
  let held: { grip: string; dx: number; dy: number } | null = null;

  const live = () => {
    for (const g of left.querySelectorAll("[data-grip]")) g.setAttribute("tabindex", "0");
  };
  let said = "";
  const draw = eachFrame(() => {
    const focus = left.contains(document.activeElement) ? document.activeElement?.getAttribute("data-grip") : null;
    left.innerHTML = before(us);
    live();
    if (focus) left.querySelector<SVGElement>(`[data-grip="${focus}"]`)?.focus();
    left.classList.toggle("nf-held", !!held);
    part(root, "after").innerHTML = after(us);
    part(root, "units").innerHTML = formulas(us);
    const now = say(judge(us).verdict);
    if (now !== said) part(root, "say").innerHTML = said = now;
  });

  const set = (k: number, angle: number, off: number) => {
    us[k] = { angle: ((angle + 540) % 360) - 180, off: Math.max(-REACH, Math.min(REACH, off)) };
    draw();
  };
  const spot = (e: PointerEvent) => {
    const r = left.querySelector("svg")!.getBoundingClientRect();
    return toInput(((e.clientX - r.left) / r.width) * S, ((e.clientY - r.top) / r.height) * S);
  };
  /** Where the pointer is along the unit's direction, from the middle of the square. */
  const along = (k: number, p: [number, number]) => {
    const a = (us[k].angle * Math.PI) / 180;
    return (p[0] - 0.5) * Math.cos(a) + (p[1] - 0.5) * Math.sin(a);
  };

  left.addEventListener("pointerdown", (e) => {
    const grip = (e.target as Element).closest("[data-grip]")?.getAttribute("data-grip");
    if (!grip || e.button) return;
    e.preventDefault();
    left.setPointerCapture(e.pointerId);
    const k = +grip[0];
    const p = spot(e);
    held = { grip, dx: us[k].off - along(k, p), dy: 0 };
    left.querySelector<SVGElement>(`[data-grip="${grip}"]`)?.focus();
    if (grip[1] === "t") {
      const a = Math.atan2(p[1] - 0.5, p[0] - 0.5);
      held.dy = us[k].angle - (a * 180) / Math.PI;
    }
    draw();
  });
  left.addEventListener("pointermove", (e) => {
    if (!held) return;
    const k = +held.grip[0];
    const p = spot(e);
    if (held.grip[1] === "k") set(k, us[k].angle, along(k, p) + held.dx);
    else set(k, (Math.atan2(p[1] - 0.5, p[0] - 0.5) * 180) / Math.PI + held.dy, us[k].off);
  });
  const drop = () => {
    held = null;
    draw();
  };
  left.addEventListener("pointerup", drop);
  left.addEventListener("pointercancel", drop);

  left.addEventListener("keydown", (e) => {
    const grip = (e.target as Element).closest("[data-grip]")?.getAttribute("data-grip");
    if (!grip) return;
    const k = +grip[0];
    const fine = e.shiftKey ? 0.2 : 1;
    if (grip[1] === "t") {
      const turn = { ArrowLeft: 5, ArrowUp: 5, ArrowRight: -5, ArrowDown: -5 }[e.key];
      if (!turn) return;
      set(k, us[k].angle + turn * fine, us[k].off);
    } else {
      const go = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!go) return;
      const a = (us[k].angle * Math.PI) / 180;
      // The line moves only across itself, by whichever way the key points most.
      const step = go[0] * Math.cos(a) + go[1] * Math.sin(a);
      if (Math.abs(step) < 0.01) return;
      set(k, us[k].angle, us[k].off + Math.sign(step) * 0.05 * fine);
    }
    e.preventDefault();
  });

  live();
  part(root, "hint").classList.add("nf-on");
  return {
    apply(state) {
      if (!STATES[state]) return;
      us = copy(state);
      draw();
    },
  };
});
