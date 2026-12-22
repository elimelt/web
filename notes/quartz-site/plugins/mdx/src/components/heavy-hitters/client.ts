// Browser side of the heavy-hitter figure: loads the recorded substream,
// draws the picked page's history through the day for the chosen summary, and
// reruns the summary up to the point set on that history.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { decode, estimate, history, l2, outcome, permutation, run, truth, type Alg, type History, type Stream } from "./model";
import { chart, changeText, META, positionText, readout, stateText, timeline, timelineAt, type View } from "./render";

let cached: Promise<Stream> | null = null;

async function fetchStream(url: string): Promise<Stream> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  let bytes = new Uint8Array(await res.arrayBuffer());
  // Some servers decompress .gz files on the way, so only inflate real gzip data.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return decode(bytes);
}

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.hh");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const sel = (name: string) => figure.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!;
  const algSel = sel("alg");
  const budgetSel = sel("budget");
  const orderSel = sel("order");
  const tl = part("timeline");
  const base = figure.dataset.base ?? "";
  let stream: Stream | null = null;
  let perm: Int32Array | null = null;
  let key = Number(figure.dataset.key) || 0;
  let t = META.records;
  let hist: History | null = null;
  let histFor = "";
  const isNarrow = () => figure.clientWidth < 480;
  let narrow = isNarrow();

  const order = (): Int32Array | null => {
    if (orderSel.value !== "shuffled" || !stream) return null;
    perm ??= permutation(stream.keys.length, 1);
    return perm;
  };

  const draw = () => {
    if (!stream) return;
    const alg = algSel.value as Alg;
    const budget = Number(budgetSel.value);
    const ord = order();
    const params = `${alg}:${budget}:${orderSel.value}:${key}`;
    if (params !== histFor) {
      hist = history(alg, budget, stream, ord, 1, key);
      histFor = params;
    }
    const s = run(alg, budget, stream, ord, t, 1);
    const a = truth(stream, ord, t);
    const o = outcome(s, a);
    const v: View = {
      alg,
      budget,
      t,
      n: s.n,
      top: o.top,
      truth: o.rows.map((r) => r.truth),
      est: o.rows.map((r) => r.est),
      lo: o.rows.map((r) => r.lo),
      hi: o.rows.map((r) => r.hi),
      reported: o.rows.map((r) => r.reported),
      hits: o.hits,
      maxErr: o.maxErr,
      bound: o.bound,
    };
    const focused = (document.activeElement as Element | null)?.closest?.(".hh-rowg")?.getAttribute("data-key");
    part("chart").innerHTML = chart(v, narrow, key);
    for (const g of part("chart").querySelectorAll<SVGGElement>(".hh-rowg")) g.setAttribute("tabindex", "0");
    if (focused) part("chart").querySelector<SVGGElement>(`.hh-rowg[data-key="${focused}"]`)?.focus();
    part("readout").innerHTML = readout(v);
    tl.innerHTML = timeline(hist!, t, narrow);
    tl.setAttribute("aria-valuenow", String(t));
    tl.setAttribute("aria-valuetext", positionText(t));
    const e = estimate(s, key, alg === "cs" ? l2(a) : 0);
    part("event").innerHTML = `${stateText(key, t, a[key], e.est, e.lo, e.hi)} ${changeText(alg, hist!, t)}`;
  };
  const { schedule, cancel } = frameScheduler(draw);

  const moveTo = (to: number) => {
    const next = Math.max(0, Math.min(META.records, Math.round(to)));
    if (next !== t) {
      t = next;
      schedule();
    }
  };

  // The history's time axis sets the point in the stream.
  let dragging = false;
  const fromPointer = (event: PointerEvent) => {
    const svg = tl.querySelector("svg");
    const pt = svg && svgPoint(svg, event);
    if (pt) moveTo(timelineAt(pt.x, narrow));
  };
  const onDown = (event: PointerEvent) => {
    if (!stream) return;
    dragging = true;
    tl.setPointerCapture(event.pointerId);
    fromPointer(event);
  };
  const onMove = (event: PointerEvent) => {
    if (dragging) fromPointer(event);
  };
  const onUp = () => {
    dragging = false;
  };
  const onTimelineKey = (event: KeyboardEvent) => {
    if (!stream || !hist) return;
    const ends = hist.changes.map((c) => c.t + 1);
    const hours = META.hourStart;
    let to: number | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") to = ends.find((e) => e > t) ?? META.records;
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") to = [...ends].reverse().find((e) => e < t) ?? 0;
    else if (event.key === "PageUp") to = hours.find((h) => h > t) ?? META.records;
    else if (event.key === "PageDown") to = [...hours].reverse().find((h) => h < t) ?? 0;
    else if (event.key === "Home") to = 0;
    else if (event.key === "End") to = META.records;
    if (to === undefined) return;
    event.preventDefault();
    moveTo(to);
  };

  // Picking a row of the top 20 draws that page's history.
  const pick = (target: EventTarget | null) => {
    const g = (target as Element | null)?.closest?.(".hh-rowg");
    if (!g || !stream) return;
    key = Number(g.getAttribute("data-key"));
    schedule();
  };
  const onChartClick = (event: MouseEvent) => pick(event.target);
  const onChartKey = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      pick(event.target);
    }
  };
  const onChange = () => schedule();
  const onResize = () => {
    const n = isNarrow();
    if (n !== narrow) {
      narrow = n;
      schedule();
    }
  };

  tl.addEventListener("pointerdown", onDown);
  tl.addEventListener("pointermove", onMove);
  tl.addEventListener("pointerup", onUp);
  tl.addEventListener("pointercancel", onUp);
  tl.addEventListener("keydown", onTimelineKey);
  part("chart").addEventListener("click", onChartClick);
  part("chart").addEventListener("keydown", onChartKey);
  figure.addEventListener("change", onChange);
  window.addEventListener("resize", onResize);

  let alive = true;
  cached ??= fetchStream(`${base}stream.u16.gz`);
  cached
    .then((s) => {
      if (!alive) return;
      stream = s;
      tl.tabIndex = 0;
      enableControls(figure);
      draw();
    })
    .catch((e) => {
      cached = null;
      part("event").textContent = `The recorded stream did not load (${(e as Error).message}).`;
    });

  return () => {
    alive = false;
    cancel();
    tl.removeEventListener("pointerdown", onDown);
    tl.removeEventListener("pointermove", onMove);
    tl.removeEventListener("pointerup", onUp);
    tl.removeEventListener("pointercancel", onUp);
    tl.removeEventListener("keydown", onTimelineKey);
    part("chart").removeEventListener("click", onChartClick);
    part("chart").removeEventListener("keydown", onChartKey);
    figure.removeEventListener("change", onChange);
    window.removeEventListener("resize", onResize);
  };
}
