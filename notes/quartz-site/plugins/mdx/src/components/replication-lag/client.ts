// Browser side of the replication lag figure. The reader picks a client and an
// operation, then clicks a replica's lane to place it at that time (or focuses
// a lane, moves the time with the arrow keys and presses Enter); clicking a
// mark removes it. In the failover figure the crash is placed the same way.
// Every change reruns the simulation over the whole axis.

import { enableControls, frameScheduler, instancePrefix, lookup, svgPoint } from "../../shared/dom";
import {
  addOp,
  clampT,
  decodeOps,
  example,
  FIGURES,
  focusOp,
  moveCrash,
  PRESETS,
  removeOp,
  simulate,
  type Guarantees,
  type Scenario,
} from "./model";
import { explanation, geometry, OFF, plots, table } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rlag");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const form = figure.querySelector<HTMLFormElement>("form.rlag-controls")!;
  const spec = FIGURES[figure.dataset.figure ?? "sessions"] ?? FIGURES.sessions;
  const ids = instancePrefix("rlag");
  const g: Guarantees = { ...OFF };
  const boxes = (["ryw", "mr", "cp"] as const).map((k) => [k, input(k)] as const);
  let sc: Scenario = decodeOps(example(spec.base), figure.dataset.ops);
  let o = simulate(sc, g);
  let selected: number | null = focusOp(o);
  let cursorT = 30;
  let cursorOn = false;

  const radio = (name: string): string => form.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? "";
  /** The width of an SVG's coordinate system: the page or the phone drawing. */
  const widthOf = (svg: SVGSVGElement): number => svg.viewBox.baseVal.width;
  /** Of the two drawings, the elements in the one the stylesheet shows. */
  const visible = <T extends Element>(sel: string): T | undefined =>
    [...figure.querySelectorAll<T>(sel)].find((el) => el.getClientRects().length > 0);

  const placeCursor = () => {
    for (const c of figure.querySelectorAll<SVGGElement>('[data-part="cursor"]')) {
      const x = geometry(sc, widthOf(c.ownerSVGElement!)).x(cursorT).toFixed(1);
      c.setAttribute("visibility", cursorOn ? "visible" : "hidden");
      for (const l of c.querySelectorAll("line")) {
        l.setAttribute("x1", x);
        l.setAttribute("x2", x);
      }
      const text = c.querySelector("text")!;
      text.setAttribute("x", x);
      text.textContent = `${cursorT} ms`;
    }
  };

  const draw = () => {
    o = simulate(sc, g);
    if (selected !== null && selected >= sc.ops.length) selected = null;
    part("plot").innerHTML = plots(o, ids, { live: true, selected });
    part("text").textContent = explanation(o, selected);
    part("reads").innerHTML = table(o, selected, true);
    part("count").textContent = `${sc.ops.length} ${sc.ops.length === 1 ? "operation" : "operations"}`;
    placeCursor();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const focusLane = (node: string) => {
    visible<SVGElement>(`.rlag-hit[data-node="${CSS.escape(node)}"]`)?.focus();
  };

  /** Places the chosen operation at a lane and time. */
  const place = (node: string, t: number) => {
    const action = radio("action");
    if (action === "crash") {
      sc = moveCrash(sc, t);
    } else {
      const res = addOp(sc, radio("client"), action === "w" ? "w" : "r", node, t);
      if (!res) return;
      sc = res.sc;
      selected = res.idx;
    }
    draw();
  };

  const remove = (idx: number) => {
    sc = removeOp(sc, idx);
    if (selected === idx) selected = null;
    else if (selected !== null && selected > idx) selected -= 1;
    draw();
  };

  const timeAt = (event: PointerEvent | MouseEvent): number | null => {
    const svg = (event.target as Element).closest<SVGSVGElement>("svg");
    if (!svg) return null;
    const p = svgPoint(svg, event);
    return p ? clampT(sc, geometry(sc, widthOf(svg)).t(p.x)) : null;
  };

  const onPointerMove = (event: PointerEvent) => {
    const t = timeAt(event);
    if (t === null) return;
    cursorT = t;
    cursorOn = !!(event.target as Element).closest(".rlag-hit, .rlag-mark");
    placeCursor();
  };
  const onPointerLeave = () => {
    cursorOn = false;
    placeCursor();
  };

  const onPlotClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const mark = target.closest<SVGElement>("[data-op]");
    if (mark) {
      remove(Number(mark.dataset.op));
      return;
    }
    const hit = target.closest<SVGElement>(".rlag-hit");
    if (!hit) return;
    const t = timeAt(event);
    if (t !== null) place(hit.dataset.node!, t);
  };

  const onPlotKey = (event: KeyboardEvent) => {
    const target = event.target as SVGElement;
    if (target.matches("[data-op]")) {
      if (["Enter", " ", "Delete", "Backspace"].includes(event.key)) {
        event.preventDefault();
        const idx = Number(target.dataset.op);
        const r = o.reads.find((x) => x.idx === idx);
        const e = o.entries.find((x) => x.op === idx);
        const node = r ? r.node : e ? e.node : sc.partitions[0].nodes[0];
        remove(idx);
        focusLane(node);
      }
      return;
    }
    if (!target.matches(".rlag-hit")) return;
    const node = target.dataset.node!;
    const step = event.shiftKey ? 5 : 1;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      cursorT = clampT(sc, cursorT + (event.key === "ArrowRight" ? step : -step));
      cursorOn = true;
      placeCursor();
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const nodes = sc.partitions.flatMap((p) => p.nodes);
      const i = nodes.indexOf(node) + (event.key === "ArrowDown" ? 1 : -1);
      if (i >= 0 && i < nodes.length) focusLane(nodes[i]);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      place(node, cursorT);
      focusLane(node);
    }
  };

  const onFocusIn = (event: FocusEvent) => {
    if ((event.target as Element).matches?.(".rlag-hit")) {
      cursorOn = true;
      placeCursor();
    }
  };
  const onFocusOut = (event: FocusEvent) => {
    if ((event.target as Element).matches?.(".rlag-hit")) {
      cursorOn = false;
      placeCursor();
    }
  };

  const onChange = (event: Event) => {
    const el = event.target as HTMLInputElement;
    if (el.type !== "checkbox") return;
    for (const [k, box] of boxes) g[k] = box.checked;
    schedule();
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !form.contains(b) || b.disabled) return;
    if (b.name === "show") {
      selected = Number(b.value);
      draw();
      figure.querySelector<HTMLButtonElement>(`button[name="show"][value="${b.value}"]`)?.focus();
    } else if (b.name === "example" && b.value in PRESETS) {
      sc = example(b.value);
      selected = focusOp(simulate(sc, g));
      draw();
    }
  };
  const onSubmit = (event: Event) => event.preventDefault();

  const plot = part("plot");
  // A reload or Back can restore ticked boxes; start from what they show.
  for (const [k, el] of boxes) g[k] = el.checked;
  enableControls(figure);
  draw();
  plot.addEventListener("pointermove", onPointerMove);
  plot.addEventListener("pointerleave", onPointerLeave);
  plot.addEventListener("click", onPlotClick);
  plot.addEventListener("keydown", onPlotKey);
  plot.addEventListener("focusin", onFocusIn);
  plot.addEventListener("focusout", onFocusOut);
  form.addEventListener("change", onChange);
  form.addEventListener("click", onClick);
  form.addEventListener("submit", onSubmit);
  return () => {
    cancel();
    plot.removeEventListener("pointermove", onPointerMove);
    plot.removeEventListener("pointerleave", onPointerLeave);
    plot.removeEventListener("click", onPlotClick);
    plot.removeEventListener("keydown", onPlotKey);
    plot.removeEventListener("focusin", onFocusIn);
    plot.removeEventListener("focusout", onFocusOut);
    form.removeEventListener("change", onChange);
    form.removeEventListener("click", onClick);
    form.removeEventListener("submit", onSubmit);
  };
}
