// Browser side of the NoC deadlock figure: drawing routes router by router,
// rerouting them in XY order, and picking a cycle of the simulated run. Every
// edit rebuilds the dependency graph and reruns the simulation.

import { frameScheduler, lookup } from "../../shared/dom";
import { CYCLE, extendError, K, MAX_ROUTES, name, node, simulate, xOf, xyRoute, yOf } from "./model";
import { cdgSvg, initialState, meshSvg, pickedColumn, routeList, stateLine, summary, timeline, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.noc-deadlock");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const s: State = initialState();
  let run = simulate(s.routes);

  const enable = () => {
    for (const c of figure.querySelectorAll<HTMLButtonElement>("button")) c.disabled = c.hasAttribute("data-keep");
  };

  const draw = () => {
    const active = document.activeElement as HTMLElement | null;
    const routerFocus = active?.closest?.("[data-node]")?.getAttribute("data-node");
    const buttonFocus = active instanceof HTMLButtonElement && figure.contains(active) ? `${active.name}:${active.value}` : null;
    const tlFocus = Boolean(active?.closest?.('[data-part="timeline"]'));
    part("mesh").innerHTML = meshSvg(s, run);
    part("cdg").innerHTML = cdgSvg(s);
    part("list").innerHTML = routeList(s);
    part("tl").innerHTML = timeline(s, run);
    part("summary").textContent = summary(s, run);
    part("status").textContent = stateLine(s, run);
    enable();
    if (routerFocus) part("mesh").querySelector<SVGGElement>(`[data-node="${routerFocus}"]`)?.focus();
    else if (tlFocus) part("tl").querySelector<HTMLElement>('[data-part="timeline"]')?.focus();
    else if (buttonFocus) {
      const [nm, val] = buttonFocus.split(":");
      const b = figure.querySelector<HTMLButtonElement>(`button[name="${nm}"]${val ? `[value="${val}"]` : ""}`);
      if (b && !b.disabled) b.focus();
      else figure.querySelector<HTMLButtonElement>('button[name="allxy"]')?.focus();
    }
  };
  const frame = frameScheduler(draw);
  const rerun = () => {
    run = simulate(s.routes);
    s.cycle = -1;
    frame.schedule();
  };

  const finish = () => {
    const d = s.drawing;
    s.drawing = null;
    if (d && d.length >= 2) {
      s.routes.push(d);
      s.status = `P${s.routes.length} added: ${name(d[0])} → ${name(d[d.length - 1])}.`;
      rerun();
    } else {
      s.status = d ? "Route dropped: a route needs at least one hop." : "";
      frame.schedule();
    }
  };

  const clickRouter = (n: number) => {
    const d = s.drawing;
    if (!d) {
      if (s.routes.length >= MAX_ROUTES) {
        s.status = `At most ${MAX_ROUTES} routes; delete one first.`;
      } else {
        s.drawing = [n];
        s.status = `P${s.routes.length + 1} starts at ${name(n)}. Click a neighboring router to extend it, and the last router again to finish.`;
      }
    } else if (d[d.length - 1] === n) {
      return finish();
    } else {
      const why = extendError(d, n);
      if (why) s.status = why;
      else {
        d.push(n);
        s.status = `P${s.routes.length + 1}: ${d.map(name).join(" → ")}. Click ${name(n)} again to finish.`;
      }
    }
    frame.schedule();
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const r = target.closest("[data-node]");
    if (r && figure.contains(r)) return clickRouter(Number(r.getAttribute("data-node")));
    const b = target.closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    s.drawing = null;
    if (b.name === "xy") {
      const p = Number(b.value);
      const old = s.routes[p];
      s.routes[p] = xyRoute(old[0], old[old.length - 1]);
      s.status = `P${p + 1} rerouted in XY order.`;
    } else if (b.name === "drop") {
      s.routes.splice(Number(b.value), 1);
      s.status = "Route deleted.";
    } else if (b.name === "allxy") {
      s.routes = s.routes.map((r) => xyRoute(r[0], r[r.length - 1]));
      s.status = "Every route rerouted in XY order: along x first, then along y.";
    } else if (b.name === "cycle") {
      s.routes = CYCLE.map((r) => r.slice());
      s.status = "Four packets that each turn clockwise around the center square.";
    } else if (b.name === "clear") {
      s.routes = [];
      s.status = "Click a router to start a route.";
    } else return;
    rerun();
  };

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as Element;
    const r = target.closest?.("[data-node]");
    if (r) {
      const n = Number(r.getAttribute("data-node"));
      const moves: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        clickRouter(n);
      } else if (event.key in moves) {
        event.preventDefault();
        const [dx, dy] = moves[event.key];
        const x = xOf(n) + dx;
        const y = yOf(n) + dy;
        if (x >= 0 && y >= 0 && x < K && y < K) part("mesh").querySelector<SVGGElement>(`[data-node="${node(x, y)}"]`)?.focus();
      } else if (event.key === "Backspace" && s.drawing) {
        event.preventDefault();
        s.drawing.pop();
        if (!s.drawing.length) s.drawing = null;
        s.status = s.drawing ? `P${s.routes.length + 1}: ${s.drawing.map(name).join(" → ")}.` : "Route dropped.";
        frame.schedule();
      } else if (event.key === "Escape" && s.drawing) {
        event.preventDefault();
        finish();
      }
      return;
    }
    const tl = target.closest?.('[data-part="timeline"]');
    if (tl) {
      const last = run.moved.length - 1;
      const col = pickedColumn(s, run);
      const next: Record<string, number> = { ArrowLeft: col - 1, ArrowDown: col - 1, ArrowRight: col + 1, ArrowUp: col + 1, Home: 0, End: last };
      if (event.key in next) {
        event.preventDefault();
        s.cycle = Math.max(0, Math.min(last, next[event.key]));
        s.status = "";
        frame.schedule();
      }
    }
  };

  // The timeline: press or drag across it to pick the cycle shown on the mesh.
  let scrubbing = false;
  const pickAt = (event: PointerEvent) => {
    const el = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-col]");
    if (!el || !part("tl").contains(el)) return;
    const col = Number(el.dataset.col);
    if (col !== pickedColumn(s, run)) {
      s.cycle = col;
      s.status = "";
      frame.schedule();
    }
  };
  const onDown = (event: PointerEvent) => {
    if (!(event.target as Element).closest('[data-part="timeline"]')) return;
    scrubbing = true;
    part("tl").setPointerCapture(event.pointerId);
    pickAt(event);
  };
  const onMove = (event: PointerEvent) => {
    if (scrubbing) pickAt(event);
  };
  const onUp = () => {
    scrubbing = false;
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  const tlBox = part("tl");
  tlBox.addEventListener("pointerdown", onDown);
  tlBox.addEventListener("pointermove", onMove);
  tlBox.addEventListener("pointerup", onUp);
  tlBox.addEventListener("pointercancel", onUp);
  enable();
  draw();

  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    tlBox.removeEventListener("pointerdown", onDown);
    tlBox.removeEventListener("pointermove", onMove);
    tlBox.removeEventListener("pointerup", onUp);
    tlBox.removeEventListener("pointercancel", onUp);
    frame.cancel();
  };
}
