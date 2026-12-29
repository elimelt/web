// Browser side: draws a driver's minute, or lets the reader set the window
// while the minute runs, seeing only what ACKs would tell a sender.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { FIRST_PATH, FIRST_WINDOW, MAX_WINDOW, SECONDS, Sender, TICK, newPath, rate, score, type Driver, type Path } from "./model.ts";
import { NAMES, W, cells, nameTops, pathSvg, pathWords, traceSvg, tripSvg, x } from "./render.ts";

/** Simulated seconds in one real second. */
const SPEED = 2.5;

define("tcp-steer", (root) => {
  const plot = part(root, "plot");
  const hand = part(root, "hand");
  const drive = part<HTMLButtonElement>(root, "drive");
  const say = part(root, "say");
  const trace = root.querySelector<SVGGElement>('[data-part="trace"]')!;
  const trip = root.querySelector<SVGGElement>('[data-part="trip"]')!;
  const rows = [...root.querySelectorAll<HTMLButtonElement>("[data-driver]")];
  /** The three runs on the path that is drawn. */
  let runs: Partial<Record<Driver, Sender>> = {};
  let path: Path = FIRST_PATH;
  let next: Path = FIRST_PATH;
  let shown: Driver = "reno";
  let live: Sender | null = null;
  let last = 0;
  let clock = 0;

  const run = (d: Driver): Sender | undefined => (runs[d] ??= d === "hand" ? undefined : new Sender(d, rate(path)).run(SECONDS));

  const show = (d: Driver) => {
    if (live) return;
    const s = run(d);
    if (!s) return start();
    shown = d;
    root.classList.remove("st-blind");
    for (const b of rows) {
      b.setAttribute("aria-checked", String(b.dataset.driver === d));
      b.tabIndex = b.dataset.driver === d ? 0 : -1;
    }
    part(root, "title").textContent = `${d === "hand" ? "Your" : `${NAMES[d]}'s`} window, in packets`;
    trace.innerHTML = traceSvg(s.points);
    trip.innerHTML = tripSvg(s.points);
  };

  const place = () => {
    hand.style.top = `${100 - (live!.aim / MAX_WINDOW) * 100}%`;
    plot.setAttribute("aria-valuenow", String(Math.round(live!.aim)));
  };

  const start = () => {
    next = newPath();
    live = new Sender("hand", rate(next));
    live.aim = FIRST_WINDOW;
    clock = 0;
    last = performance.now();
    root.classList.add("st-blind");
    part(root, "title").textContent = "Your window, in packets";
    for (const b of rows) b.disabled = true;
    say.setAttribute("aria-live", "off");
    drive.textContent = "Stop";
    hand.hidden = false;
    for (const [k, v] of Object.entries({ role: "slider", tabindex: "0", "aria-label": "Your window, in packets", "aria-orientation": "vertical", "aria-valuemin": "1", "aria-valuemax": String(MAX_WINDOW) })) plot.setAttribute(k, v);
    place();
    plot.focus({ preventScroll: true });
    requestAnimationFrame(step);
  };

  const step = (now: number) => {
    if (!live) return;
    // A hidden tab stops the clock instead of skipping ahead.
    clock += (Math.min(now - last, 100) / 1000) * SPEED;
    last = now;
    live.run(Math.min(clock, SECONDS));
    trace.innerHTML = traceSvg(live.points);
    trip.innerHTML = tripSvg(live.points);
    hand.style.left = `${(x(live.points.length * TICK) / W) * 100}%`;
    const recent = live.points.slice(-10);
    const lost = recent.reduce((n, p) => n + p.lost, 0);
    const text = clock < 5 ? "Drag up and down in the drawing, or hold ↑ and ↓. Use the link, and don't lose packets." : `Last round trip ${Math.round((recent.at(-1)?.trip ?? 0.1) * 1000)} ms. ${lost ? `${lost.toLocaleString("en-US")} packets lost in the last second.` : "Nothing lost in the last second."}`;
    if (say.textContent !== text) say.textContent = text;
    if (clock < SECONDS) requestAnimationFrame(step);
    else finish();
  };

  const finish = () => {
    const s = live!;
    live = null;
    hand.hidden = true;
    say.setAttribute("aria-live", "polite");
    for (const k of ["role", "tabindex", "aria-label", "aria-orientation", "aria-valuemin", "aria-valuemax", "aria-valuenow"]) plot.removeAttribute(k);
    drive.textContent = "Drive again";
    enable(root);
    const done = s.points.length >= SECONDS / TICK;
    if (done) {
      path = next;
      runs = { hand: s };
      root.querySelector('[data-part="path"]')!.innerHTML = pathSvg(path);
      part(root, "names").querySelectorAll<HTMLElement>("span").forEach((el, i) => (el.style.top = nameTops(path)[i]));
      for (const b of rows) b.querySelectorAll("[data-cell]").forEach((c, i) => (c.textContent = cells(score(run(b.dataset.driver as Driver)!))[i]));
      const more = Math.round(score(s).share * 100) - Math.round(score(run("reno")!).share * 100);
      const by = `${Math.abs(more)} ${Math.abs(more) === 1 ? "point" : "points"}`;
      say.textContent = `${more > 0 ? `You used ${by} more of the link than Reno did` : more < 0 ? `Reno used ${by} more of the link than you did` : "You used as much of the link as Reno did"}. ${pathWords(path)}`;
    } else say.textContent = "Stopped before the minute was over, so there is no score.";
    show(done ? "hand" : shown === "hand" && !runs.hand ? "reno" : shown);
    drive.focus({ preventScroll: true });
  };

  const aim = eachFrame(() => live && place());
  const point = (event: PointerEvent) => {
    if (!live) return;
    const box = plot.getBoundingClientRect();
    live.aim = Math.max(1, Math.min(MAX_WINDOW, (1 - (event.clientY - box.top) / box.height) * MAX_WINDOW));
    aim();
  };
  plot.addEventListener("pointerdown", (event) => {
    if (!live) return;
    plot.setPointerCapture(event.pointerId);
    point(event);
  });
  plot.addEventListener("pointermove", (event) => event.buttons && point(event));
  plot.addEventListener("keydown", (event) => {
    const by = { ArrowUp: 10, ArrowRight: 10, ArrowDown: -10, ArrowLeft: -10, PageUp: 100, PageDown: -100, Home: -MAX_WINDOW, End: MAX_WINDOW }[event.key];
    if (!live || !by) return;
    event.preventDefault();
    live.aim = Math.max(1, Math.min(MAX_WINDOW, live.aim + by));
    aim();
  });
  drive.addEventListener("click", () => (live ? finish() : start()));
  part(root, "board").addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-driver]");
    if (b) show(b.dataset.driver as Driver);
  });
  part(root, "board").addEventListener("keydown", (event) => {
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const have = rows.filter((b) => b.dataset.driver !== "hand" || runs.hand);
    const next = have[(have.findIndex((b) => b.dataset.driver === shown) + by + have.length) % have.length];
    show(next.dataset.driver as Driver);
    next.focus();
  });
  enable(root);
  for (const b of rows) b.tabIndex = b.dataset.driver === "reno" ? 0 : -1;
  return {
    apply(driver) {
      show(driver as Driver);
    },
  };
});
