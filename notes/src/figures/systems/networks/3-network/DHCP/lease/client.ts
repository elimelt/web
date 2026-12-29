// Browser side of the lease staircase: the outage is dragged by its middle or
// by either end, or moved with the arrow keys.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { HOUR, OPENING, RANGE, STEP, drag, hours, parse, play, type State } from "./model.ts";
import { bestText, stairsHtml, verdictHtml } from "./render.ts";

type Part = "from" | "to" | "all";

define("dhcp-lease", (root) => {
  const lane = part(root, "lane");
  const band = part(root, "band");
  const second = part<HTMLInputElement>(root, "second");
  const handles = [...root.querySelectorAll<HTMLButtonElement>("[data-drag]")];
  let s: State = OPENING;
  let best: number | null = null;

  const draw = eachFrame(() => {
    band.style.left = `${(100 * s.from) / RANGE}%`;
    band.style.width = `${(100 * (s.to - s.from)) / RANGE}%`;
    part(root, "long").textContent = `down ${hours(s.to - s.from)}`;
    part(root, "stairs").innerHTML = stairsHtml(s);
    part(root, "said").innerHTML = verdictHtml(s);
    second.checked = s.second;
    if (play(s).gaps.length) best = Math.min(best ?? Infinity, s.to - s.from);
    part(root, "best").textContent = bestText(best);
    for (const h of handles) {
      h.setAttribute("aria-valuenow", String((h.dataset.drag === "to" ? s.to : s.from) / HOUR));
      h.setAttribute("aria-valuetext", `down from ${hours(s.from)} to ${hours(s.to)}`);
    }
  });
  const set = (next: State) => {
    s = next;
    draw();
  };

  enable(root);
  for (const h of handles) {
    const which = h.dataset.drag as Part;
    const now = () => (which === "to" ? s.to : s.from);
    let grab: { x: number; t: number } | null = null;
    h.addEventListener("pointerdown", (e) => {
      grab = { x: e.clientX, t: now() };
      h.setPointerCapture?.(e.pointerId);
    });
    h.addEventListener("pointermove", (e) => {
      if (grab) set(drag(s, which, grab.t + ((e.clientX - grab.x) / lane.clientWidth) * RANGE));
    });
    for (const end of ["pointerup", "pointercancel", "lostpointercapture"]) h.addEventListener(end, () => (grab = null));
    h.addEventListener("keydown", (e) => {
      const by = { ArrowLeft: -STEP, ArrowDown: -STEP, ArrowRight: STEP, ArrowUp: STEP, PageDown: -3 * HOUR, PageUp: 3 * HOUR, Home: -RANGE, End: RANGE }[e.key];
      if (by === undefined) return;
      e.preventDefault();
      set(drag(s, which, now() + by));
    });
  }
  second.addEventListener("change", () => set({ ...s, second: second.checked }));
  return { apply: (state) => set(parse(state)) };
});
