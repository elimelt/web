// Browser side of the pairing exchange figure: picking two numbers pairs
// them, and picking two arcs that are not nested exchanges their ends.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { exchange, join, largest, randomPairing, randomValues, relation, spread, type Arc } from "./model";
import { HINT, initialState, summary, svg, table, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.pair-greedy");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const plot = part("plot");
  let s: State = initialState(Number(figure.dataset.n) || 8, Number(figure.dataset.seed) || 8);
  let reshuffles = 0;

  const draw = () => {
    const focused = (document.activeElement as Element | null)?.closest?.("[data-pt],[data-arc]");
    const focusKey = focused ? (focused.getAttribute("data-pt") !== null ? `pt:${focused.getAttribute("data-pt")}` : `arc:${focused.getAttribute("data-arc")}`) : null;
    const layout = focused?.closest("svg")?.classList.contains("pair-greedy-narrow") ? "narrow" : "wide";
    plot.innerHTML = svg(s, "wide") + svg(s, "narrow");
    const tableWrap = part("table");
    tableWrap.innerHTML = table(s);
    const t = tableWrap.querySelector("table");
    if (t) {
      const wrap = document.createElement("div");
      wrap.className = "table-container";
      t.replaceWith(wrap);
      wrap.append(t);
    }
    part("summary").textContent = summary(s);
    part("status").textContent = s.status || HINT;
    if (focusKey) {
      const [kind, v] = focusKey.split(":");
      const target = plot.querySelector<SVGGElement>(`.pair-greedy-${layout} [data-${kind}="${v}"]`);
      target?.focus();
    }
  };
  const frame = frameScheduler(draw);

  const maxText = () => {
    const L = largest(s.values, s.partner);
    return L ? String(L.max) : "undefined";
  };

  const pickPoint = (i: number) => {
    const p = s.picked;
    if (p && "point" in p && p.point !== i) {
      const before = maxText();
      s.partner = join(s.partner, p.point, i);
      s.picked = null;
      s.status = `Paired ${s.values[Math.min(p.point, i)]} with ${s.values[Math.max(p.point, i)]}. Largest sum ${before} → ${maxText()}.`;
    } else if (p && "point" in p) {
      s.picked = null;
      s.status = "";
    } else {
      s.picked = { point: i };
      s.status = `Picked ${s.values[i]}. Pick the number to pair it with.`;
    }
    frame.schedule();
  };

  const pickArc = (a: Arc) => {
    const p = s.picked;
    if (p && "arc" in p) {
      const b = p.arc;
      if (b[0] === a[0] && b[1] === a[1]) {
        s.picked = null;
        s.status = "";
      } else if (relation(a, b) === "nested") {
        s.picked = { arc: a };
        s.status = "Those two arcs are already nested. Picked the second one instead.";
      } else {
        const before = maxText();
        const spanBefore = spread(s.partner);
        const kind = relation(a, b) === "crossing" ? "crossing" : "side-by-side";
        s.partner = exchange(s.partner, a, b);
        s.picked = null;
        const [p1, p2, p3, p4] = [...a, ...b].sort((x, y) => x - y);
        const v = s.values;
        s.status = `Exchanged the ${kind} arcs for ${v[p1]} + ${v[p4]} and ${v[p2]} + ${v[p3]}. Largest sum ${before} → ${maxText()}; sum of squared spans ${spanBefore} → ${spread(s.partner)}.`;
      }
    } else {
      s.picked = { arc: a };
      s.status = `Picked ${s.values[a[0]]} + ${s.values[a[1]]}. Dashed arcs cross it or sit beside it; pick one to exchange.`;
    }
    frame.schedule();
  };

  const activate = (target: Element) => {
    const pt = target.closest("[data-pt]");
    if (pt) return pickPoint(Number(pt.getAttribute("data-pt")));
    const arc = target.closest("[data-arc]");
    if (arc) {
      const [i, j] = arc.getAttribute("data-arc")!.split("-").map(Number);
      return pickArc([i, j]);
    }
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    if (plot.contains(target)) return activate(target);
    const b = target.closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    reshuffles++;
    if (b.name === "shuffle") {
      s.partner = randomPairing(s.n, s.seed + 7919 * reshuffles);
      s.status = "A new random pairing.";
    } else if (b.name === "numbers") {
      s.values = randomValues(s.n, s.seed + 104729 * reshuffles);
      s.status = "New numbers, same pairing.";
    }
    s.picked = null;
    frame.schedule();
  };
  const onKey = (event: KeyboardEvent) => {
    const target = event.target as Element;
    if ((event.key === "Enter" || event.key === " ") && target.closest?.("[data-pt],[data-arc]")) {
      event.preventDefault();
      activate(target);
    } else if (event.key === "Escape" && s.picked) {
      s.picked = null;
      s.status = "";
      frame.schedule();
    }
  };

  figure.addEventListener("click", onClick);
  plot.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    plot.removeEventListener("keydown", onKey);
    frame.cancel();
  };
}
