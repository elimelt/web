// Browser side of the MinHash and LSH figure: loads the recorded agreement
// bits; picking a point on the (r, b) plane regroups them into bands, and
// picking a similarity bin on the S-curve chooses which pair the grid shows.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { agrees, binPairs, clampSetting, decode, evaluate, type Pairs, type Result } from "./model";
import { binOf, curveChart, grid, pairText, plane, planeAt, readout, type View } from "./render";

let cached: Promise<Pairs> | null = null;

async function fetchPairs(url: string): Promise<Pairs> {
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
  const figure = root.querySelector<HTMLElement>("figure.ml");
  if (!figure) return () => {};
  const { part, output, button } = lookup(figure);
  const base = figure.dataset.base ?? "";
  const planeBox = part("plane");
  let b = Number(figure.dataset.b) || 32;
  let r = Number(figure.dataset.r) || 8;
  let pair = Number(figure.dataset.pair) || 0;
  let pairs: Pairs | null = null;
  let result: Result | null = null;
  let resultFor = "";
  const isNarrow = () => figure.clientWidth < 480;
  let narrow = isNarrow();

  const draw = () => {
    output("setting").value = `${b} band${b === 1 ? "" : "s"} of ${r} row${r === 1 ? "" : "s"}`;
    planeBox.innerHTML = plane(b, r);
    if (!pairs) return;
    const p = pairs;
    if (resultFor !== `${b}x${r}`) {
      result = evaluate(p, b, r);
      resultFor = `${b}x${r}`;
    }
    const bin = binOf(p.J[pair]);
    const inBin = binPairs(p.J, bin);
    const agree = (t: number) => agrees(p, pair, t);
    const v: View = { b, r, J: p.J, estimate: result!.estimate, candidate: result!.candidate, bins: result!.bins };
    part("grid").innerHTML = grid(agree, b, r);
    part("pair").innerHTML = pairText(p.J[pair], agree, b, r, bin, inBin.indexOf(pair), inBin.length);
    const focused = (document.activeElement as Element | null)?.closest?.(".ml-bin")?.getAttribute("data-bin");
    part("curve").innerHTML = curveChart(v, narrow, bin);
    for (const g of part("curve").querySelectorAll<SVGGElement>(".ml-bin")) g.setAttribute("tabindex", "0");
    if (focused) part("curve").querySelector<SVGGElement>(`.ml-bin[data-bin="${focused}"]`)?.focus();
    part("readout").innerHTML = readout(v);
  };
  const { schedule, cancel } = frameScheduler(draw);

  const set = (nb: number, nr: number) => {
    if (!pairs) return;
    const s = clampSetting(nb, nr);
    if (s.b !== b || s.r !== r) {
      b = s.b;
      r = s.r;
      schedule();
    }
  };

  const onPlaneClick = (event: MouseEvent) => {
    const svg = planeBox.querySelector("svg");
    const pt = svg && svgPoint(svg, event);
    if (!pt) return;
    const at = planeAt(pt.x, pt.y);
    set(at.b, at.r);
  };
  const onPlaneKey = (event: KeyboardEvent) => {
    const moves: Record<string, [number, number]> = {
      ArrowRight: [b, r + 1],
      ArrowLeft: [b, r - 1],
      ArrowUp: [b + 1, r],
      ArrowDown: [b - 1, r],
      PageUp: [b * 2, r],
      PageDown: [b / 2, r],
    };
    const to = moves[event.key];
    if (!to) return;
    event.preventDefault();
    set(Math.max(1, to[0]), to[1]);
  };

  const showBin = (j: number) => {
    if (!pairs) return;
    const inBin = binPairs(pairs.J, j);
    if (!inBin.length) return;
    pair = inBin[0];
    schedule();
  };
  const onCurveClick = (event: MouseEvent) => {
    const g = (event.target as Element).closest(".ml-bin");
    if (g) showBin(Number(g.getAttribute("data-bin")));
  };
  const onCurveKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest(".ml-bin");
    if (g && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      showBin(Number(g.getAttribute("data-bin")));
    }
  };
  const step = (by: number) => () => {
    if (!pairs) return;
    const inBin = binPairs(pairs.J, binOf(pairs.J[pair]));
    const at = inBin.indexOf(pair);
    pair = inBin[(at + by + inBin.length) % inBin.length];
    schedule();
  };
  const prev = step(-1);
  const next = step(1);
  const onResize = () => {
    const n = isNarrow();
    if (n !== narrow) {
      narrow = n;
      schedule();
    }
  };

  planeBox.addEventListener("click", onPlaneClick);
  planeBox.addEventListener("keydown", onPlaneKey);
  part("curve").addEventListener("click", onCurveClick);
  part("curve").addEventListener("keydown", onCurveKey);
  button("prev").addEventListener("click", prev);
  button("next").addEventListener("click", next);
  window.addEventListener("resize", onResize);

  let alive = true;
  cached ??= fetchPairs(`${base}pairs.bin.gz`);
  cached
    .then((p) => {
      if (!alive) return;
      pairs = p;
      planeBox.tabIndex = 0;
      enableControls(figure);
      draw();
    })
    .catch((e) => {
      cached = null;
      part("readout").textContent = `The recorded pairs did not load (${(e as Error).message}).`;
    });

  return () => {
    alive = false;
    cancel();
    planeBox.removeEventListener("click", onPlaneClick);
    planeBox.removeEventListener("keydown", onPlaneKey);
    part("curve").removeEventListener("click", onCurveClick);
    part("curve").removeEventListener("keydown", onCurveKey);
    button("prev").removeEventListener("click", prev);
    button("next").removeEventListener("click", next);
    window.removeEventListener("resize", onResize);
  };
}
