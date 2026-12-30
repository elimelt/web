// Browser side: a line goes in after the marked line, × takes a line out, and every change runs all orders again.

import { define, part } from "#lib/figure.ts";
import { MAX, every, type Line, type Result, type Setup } from "./model.ts";
import { cardsHtml, driverHtml, orderHtml, routineHtml, sayHtml, telling, whichHtml } from "./render.ts";

define("virtio-sleep-routine", (root) => {
  const setup: Setup = { lines: root.dataset.lines!.split(" ") as Line[], driverMb: true, late: root.dataset.late === "true" };
  const lastPlace = () => setup.lines.findLastIndex((l) => l !== "sleep");
  let at = lastPlace();
  let r: Result = every(setup);
  let shown = telling(r, setup.lines);

  /** Redraws, and gives the focus back to the control that had it, or to the one named. */
  const draw = (focus?: string) => {
    const live = document.activeElement as HTMLElement | null;
    const had = live && root.contains(live) ? ["at", "out", "card"].flatMap((k) => (live.dataset[k] === undefined ? [] : [`[data-${k}="${live.dataset[k]}"]`]))[0] ?? (live.getAttribute("name") ? `[name="${live.getAttribute("name")}"]` : undefined) : undefined;
    part(root, "routine").innerHTML = routineHtml(setup, r, at, shown, true);
    part(root, "cards").innerHTML = cardsHtml(setup, true);
    part(root, "driver").innerHTML = driverHtml(setup, true);
    part(root, "order").innerHTML = orderHtml(r, shown);
    part(root, "which").textContent = whichHtml(r, shown);
    for (const name of ["back", "next"]) part<HTMLButtonElement>(root, name).disabled = false;
    const say = sayHtml(setup, r);
    if (part(root, "say").innerHTML !== say) part(root, "say").innerHTML = say;
    const to = focus ?? had;
    if (to) root.querySelector<HTMLElement>(to)?.focus({ preventScroll: true });
  };
  const change = (focus?: string) => {
    r = every(setup);
    shown = telling(r, setup.lines);
    draw(focus);
  };

  root.addEventListener("click", (event) => {
    const t = event.target as HTMLElement;
    const dot = t.closest<HTMLElement>("[data-order]");
    const b = t.closest<HTMLButtonElement>("button");
    if (dot) {
      shown = Number(dot.dataset.order);
      draw();
    } else if (!b || b.getAttribute("aria-disabled") === "true") return;
    else if (b.dataset.at) {
      at = Number(b.dataset.at);
      draw();
    } else if (b.dataset.out) {
      const i = Number(b.dataset.out);
      setup.lines.splice(i, 1);
      if (at >= i) at--;
      change(setup.lines.length ? `[data-out="${Math.min(i, setup.lines.length - 1)}"]` : "[data-card]");
    } else if (b.dataset.card) {
      const l = b.dataset.card as Line;
      if (setup.lines.length >= MAX) return;
      // Sleeping is the last thing a routine does.
      if (l === "sleep") setup.lines.push(l);
      else setup.lines.splice(++at, 0, l);
      change();
    } else if (b.name === "driver-mb") {
      setup.driverMb = !setup.driverMb;
      change();
    } else {
      const n = r.orders.length;
      shown = (shown + (b.name === "next" ? 1 : n - 1)) % n;
      draw();
    }
  });

  draw();
  return {
    /** "look ask look sleep", with "driver-late" after it to take out the driver's barrier. */
    apply(state) {
      const words = state.split(" ");
      setup.driverMb = !words.includes("driver-late");
      setup.lines = words.filter((w) => w !== "driver-late") as Line[];
      at = lastPlace();
      change();
    },
  };
});
