// Browser side of the NocMesh figure: enables the controls, reruns the
// simulation for the chosen state, and recomputes the latency curves (in
// slices, so the page stays responsive) when the traffic pattern changes.

import { enableControls, lookup } from "../../shared/dom";
import { curveFor, curveSvg, CURVE_RATES, detailRun, meshSvg, readout, VC_OPTIONS, YMAX, type CurvePoint, type Curves, type State } from "./render";
import type { Pattern, Result } from "./model";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.noc");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const state: State = JSON.parse(figure.dataset.state ?? "{}");
  const cache = new Map<Pattern, Curves>();
  cache.set(state.pattern, JSON.parse(figure.dataset.curves ?? "{}"));
  let run: Result | undefined;
  let token = 0; // the latest detail request
  let curveToken = 0; // the latest curve computation
  let filling: Pattern | undefined;
  let partial: Curves | undefined;
  const timers = new Set<number>();
  const later = (fn: () => void, ms = 0) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  };
  const curves = (): Curves => cache.get(state.pattern) ?? (filling === state.pattern && partial ? partial : {});

  const drawCurve = () => {
    part("curve").innerHTML = curveSvg(state, curves(), run);
  };
  const drawDetail = () => {
    run = detailRun(state);
    part("mesh").innerHTML = meshSvg(state, run);
    part("readout").innerHTML = readout(state, run);
    drawCurve();
  };

  // Compute the three curves for a pattern one point per slice; a slider move
  // does not restart a computation already running for the same pattern.
  const fillCurves = () => {
    const p = state.pattern;
    if (cache.has(p) || filling === p) return;
    const my = ++curveToken;
    filling = p;
    const mine: Curves = Object.fromEntries(VC_OPTIONS.map((v) => [String(v), [] as CurvePoint[]]));
    partial = mine;
    const jobs: [number, number][] = [];
    for (const v of VC_OPTIONS) for (let i = 0; i < CURVE_RATES.length; i++) jobs.push([v, i]);
    const stopped = new Set<number>();
    const step = (j: number) => {
      if (my !== curveToken) return;
      if (j === jobs.length) {
        cache.set(p, mine);
        filling = undefined;
        if (state.pattern === p) drawCurve();
        return;
      }
      const [v, i] = jobs[j];
      if (!stopped.has(v)) {
        const pts = mine[String(v)];
        pts.push(curveFor(p, v, [CURVE_RATES[i]])[0]);
        const n = pts.length;
        if (n >= 2 && pts[n - 1].latency > YMAX && pts[n - 2].latency > YMAX) stopped.add(v);
        if (state.pattern === p) drawCurve();
      }
      later(() => step(j + 1));
    };
    step(0);
  };

  const press = (group: string, value: string) => {
    for (const b of part(group).querySelectorAll<HTMLButtonElement>("button")) {
      b.setAttribute("aria-pressed", String(b.dataset[group === "patterns" ? "pattern" : "vcs"] === value));
    }
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    const my = ++token;
    if (b.dataset.pattern) {
      state.pattern = b.dataset.pattern as Pattern;
      press("patterns", state.pattern);
      if (filling && filling !== state.pattern) {
        curveToken++; // abandon the other pattern's curves
        filling = undefined;
      }
    } else if (b.dataset.vcs) {
      state.vcs = Number(b.dataset.vcs);
      press("vcs", String(state.vcs));
    } else return;
    later(() => {
      if (my !== token) return;
      drawDetail();
      fillCurves();
    }, 20);
  };

  const onInput = (event: Event) => {
    const t = event.target as HTMLInputElement;
    if (t.name !== "rate" || !figure.contains(t)) return;
    state.rate = Number(t.value);
    const text = state.rate.toFixed(2);
    output("rate-out").value = text;
    t.setAttribute("aria-valuetext", `${text} flits per node per cycle`);
    run = undefined;
    drawCurve();
    const my = ++token;
    later(() => {
      if (my !== token) return;
      drawDetail();
      fillCurves();
    }, 80);
  };

  input("rate").value = String(state.rate);
  enableControls(figure);
  figure.addEventListener("click", onClick);
  figure.addEventListener("input", onInput);
  return () => {
    token++;
    curveToken++;
    for (const id of timers) window.clearTimeout(id);
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("input", onInput);
  };
}
