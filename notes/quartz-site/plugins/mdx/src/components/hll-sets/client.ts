// Browser side of the HyperLogLog set-operations figure: dragging a range or
// its ends re-sketches A and B from the recorded hashes, merges them, and
// redraws the registers and the estimates. The spread over many hash
// functions is recomputed once the ranges stop moving.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { HASHES } from "./data";
import { spread, type Estimates, type Range } from "./model";
import { compute, initialState, N, panels, ranges, SEEDS, STEP, strip, summary, table, xOf, type State } from "./render";

type Drag = "lo" | "hi" | "body";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.hll-sets");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="p"]')!;
  const s: State = initialState({ p: select.value, a: figure.dataset.a, b: figure.dataset.b });
  let rms: Estimates | null = null;
  let timer = 0;
  let drag: { set: "a" | "b"; kind: Drag; start: number; from: Range; id: number } | null = null;

  const svgEl = () => part("strip").querySelector<SVGSVGElement>("svg")!;

  /** Moves the brushes and the overlap in place, so focus and pointer capture survive. */
  const placeStrip = () => {
    const svg = svgEl();
    for (const set of ["a", "b"] as const) {
      const r = s[set];
      const x0 = xOf(r[0]);
      const x1 = xOf(r[1]);
      const body = svg.querySelector<SVGGElement>(`.hll-sets-body[data-set="${set}"]`)!;
      const fill = body.querySelector("rect")!;
      fill.setAttribute("x", String(x0));
      fill.setAttribute("width", String(x1 - x0));
      body.querySelector("text")!.setAttribute("x", String((x0 + x1) / 2));
      body.setAttribute("aria-valuenow", String(r[0] + 1));
      body.setAttribute("aria-valuetext", `ranks ${r[0] + 1} to ${r[1]}`);
      for (const [end, x] of [["lo", x0], ["hi", x1]] as const) {
        const h = svg.querySelector<SVGGElement>(`.hll-sets-handle[data-set="${set}"][data-drag="${end}"]`)!;
        const [hit, grip] = h.querySelectorAll("rect");
        hit.setAttribute("x", String(x - 12));
        grip.setAttribute("x", String(x - 3));
        h.setAttribute("aria-valuenow", String(end === "lo" ? r[0] + 1 : r[1]));
      }
    }
    const lo = Math.max(s.a[0], s.b[0]);
    const hi = Math.min(s.a[1], s.b[1]);
    const ov = svg.querySelector<SVGRectElement>('[data-part="overlap"]')!;
    ov.setAttribute("x", String(xOf(lo)));
    ov.setAttribute("width", String(hi > lo ? xOf(hi) - xOf(lo) : 0));
  };

  const drawTable = (c = compute(s)) => {
    const wrap = part("table");
    wrap.innerHTML = table(s, c, rms);
    const t = wrap.querySelector("table");
    if (t) {
      const box = document.createElement("div");
      box.className = "table-container";
      t.replaceWith(box);
      box.append(t);
    }
    part("summary").textContent = summary(s, rms);
  };

  const draw = () => {
    placeStrip();
    const c = compute(s);
    const [ga, gb, gu] = panels(c);
    part("ga").innerHTML = ga;
    part("gb").innerHTML = gb;
    part("gu").innerHTML = gu;
    part("ranges").innerHTML = ranges(s);
    part("seed").textContent = s.seed ? `hash function ${s.seed}: the recorded hash remixed` : "recorded MurmurHash64A";
    drawTable(c);
  };
  const frame = frameScheduler(draw);

  const changed = () => {
    rms = null;
    frame.schedule();
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      rms = spread(s.p, HASHES, s.a, s.b, SEEDS);
      drawTable();
    }, 250);
  };

  const snap = (x: number) => Math.round(x / STEP) * STEP;
  const setRange = (set: "a" | "b", kind: Drag, from: Range, delta: number) => {
    const n = N();
    let [lo, hi] = from;
    if (kind === "body") {
      const w = hi - lo;
      lo = Math.max(0, Math.min(n - w, snap(lo + delta)));
      hi = lo + w;
    } else if (kind === "lo") lo = Math.max(0, Math.min(hi - STEP, snap(lo + delta)));
    else hi = Math.min(n, Math.max(lo + STEP, snap(hi + delta)));
    if (lo !== s[set][0] || hi !== s[set][1]) {
      s[set] = [lo, hi];
      changed();
    }
  };

  const rankAt = (event: PointerEvent) => {
    const p = svgPoint(svgEl(), event);
    return p ? (p.x / 600) * N() : null;
  };

  const onDown = (event: PointerEvent) => {
    const el = (event.target as Element).closest<SVGGElement>("[data-drag]");
    if (!el || event.button !== 0) return;
    const start = rankAt(event);
    if (start === null) return;
    event.preventDefault();
    el.focus({ preventScroll: true });
    const set = el.dataset.set as "a" | "b";
    drag = { set, kind: el.dataset.drag as Drag, start, from: [...s[set]] as Range, id: event.pointerId };
    svgEl().setPointerCapture(event.pointerId);
  };
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const r = rankAt(event);
    if (r !== null) setRange(drag.set, drag.kind, drag.from, r - drag.start);
  };
  const onUp = () => {
    drag = null;
  };

  const onKey = (event: KeyboardEvent) => {
    const el = (event.target as Element).closest<SVGGElement>("[data-drag]");
    if (!el) return;
    const big = event.shiftKey ? 10 : 1;
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };
    if (!(event.key in steps)) return;
    event.preventDefault();
    const set = el.dataset.set as "a" | "b";
    setRange(set, el.dataset.drag as Drag, s[set], steps[event.key] * big * STEP);
  };

  const onInput = () => {
    s.p = Number(select.value);
    changed();
  };
  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="rehash"]');
    if (!b) return;
    s.seed += 1;
    frame.schedule();
  };

  const stripEl = part("strip");
  stripEl.addEventListener("pointerdown", onDown);
  stripEl.addEventListener("pointermove", onMove);
  stripEl.addEventListener("pointerup", onUp);
  stripEl.addEventListener("pointercancel", onUp);
  stripEl.addEventListener("keydown", onKey);
  select.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  // The build drew the default precision; a restored select may differ.
  if (Number(figure.dataset.p) !== s.p) {
    part("strip").innerHTML = strip(s);
    changed();
  }

  return () => {
    stripEl.removeEventListener("pointerdown", onDown);
    stripEl.removeEventListener("pointermove", onMove);
    stripEl.removeEventListener("pointerup", onUp);
    stripEl.removeEventListener("pointercancel", onUp);
    stripEl.removeEventListener("keydown", onKey);
    select.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
    frame.cancel();
    window.clearTimeout(timer);
  };
}
