// Browser side of the reverse diffusion figure (the forward figure is static).
// The trained weights load when the figure scrolls into view. Choosing a cell
// of the sampler grid reruns that run in the browser, from the same starting
// noise the build used, and plays its trajectory in the large plot; dragging
// along the timeline, or the arrow keys on it, scrubs the run.

import { enableControls, frameScheduler, prefersReducedMotion, svgPoint, whenVisible } from "../../shared/dom";
import { num } from "../../shared/format";
import { gaussians, linearAlphaBars, loadNet, sampler, timesteps, type Net, type Trajectory, type Weights } from "./model";
import {
  BIG,
  cellKey,
  dotPath,
  etaOf,
  N_REVERSE,
  noiseFor,
  reverseReadout,
  stateT,
  thumbDots,
  timelineAttrs,
  timelineInner,
  tlX,
  TL,
  type Cell,
  type SamplerName,
} from "./render";

const nets = new Map<string, Promise<Net>>();
function fetchNet(src: string): Promise<Net> {
  let net = nets.get(src);
  if (!net) {
    net = fetch(src)
      .then((r) => {
        if (!r.ok) throw new Error(`${src}: HTTP ${r.status}`);
        return r.json() as Promise<Weights>;
      })
      .then(loadNet);
    net.catch(() => nets.delete(src));
    nets.set(src, net);
  }
  return net;
}

const yieldToPage = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const parseCell = (key: string): Cell => {
  const i = key.lastIndexOf("-");
  return { sampler: key.slice(0, i) as SamplerName, steps: Number(key.slice(i + 1)) };
};
const fmt = (k: number) => k.toLocaleString("en-US");

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.dfst.dfs-rev");
  if (!figure) return () => {};
  const part = (name: string) => figure.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
  const xt = part("xt");
  const x0 = part("x0");
  const tl = part("timeline") as unknown as SVGSVGElement;
  const readout = part("readout");
  const timing = part("timing");
  const out = figure.querySelector<HTMLOutputElement>('output[name="done"]')!;
  const check = figure.querySelector<HTMLInputElement>('input[name="x0"]')!;
  const cells = Array.from(figure.querySelectorAll<HTMLButtonElement>("button.dfs-cell"));
  const seed = Number(figure.dataset.seed) || 1;
  const src = figure.dataset.src ?? "";
  const ab = linearAlphaBars();
  const startNoise = gaussians(2 * N_REVERSE, seed);

  let selected = parseCell(figure.dataset.open ?? "ddpm-1000");
  let done = Number(figure.querySelector<SVGElement>(".dfs-tl")?.getAttribute("aria-valuenow")) || 0;
  let alive = true;
  let anim = 0;
  const runs = new Map<string, Trajectory>();
  const pending = new Map<string, Promise<Trajectory | null>>();

  const draw = () => {
    const k = selected.steps;
    const run = runs.get(cellKey(selected));
    if (run) {
      const d = Math.min(done, run.states.length - 1);
      xt.setAttribute("d", dotPath(run.states[d], BIG, 1));
      const guess = check.checked && d < run.x0.length ? run.x0[d] : null;
      x0.setAttribute("d", guess ? dotPath(guess, BIG, 1) : "");
      readout.textContent = reverseReadout(selected, d);
    } else if (done === 0) {
      // Every cell starts from the same noise, so show it while the run computes.
      xt.setAttribute("d", dotPath(startNoise, BIG, 1));
      x0.setAttribute("d", "");
    }
    out.value = `${fmt(done)} / ${fmt(k)}`;
    tl.innerHTML = timelineInner(k, done);
    for (const [a, v] of Object.entries(timelineAttrs(k, done))) tl.setAttribute(a, v);
    for (const b of cells) b.setAttribute("aria-pressed", String(b.value === cellKey(selected)));
  };
  const { schedule, cancel } = frameScheduler(draw);

  const stop = () => {
    if (anim) cancelAnimationFrame(anim);
    anim = 0;
  };
  const play = () => {
    stop();
    const k = selected.steps;
    if (prefersReducedMotion()) {
      done = k;
      schedule();
      return;
    }
    const duration = Math.min(5000, Math.max(1600, k * 450));
    const t0 = performance.now();
    const tick = (now: number) => {
      // A frame's timestamp can precede t0, so clamp at the first state too.
      done = Math.max(0, Math.min(k, Math.round(((now - t0) / duration) * k)));
      draw();
      if (done >= k || !alive) return stop();
      anim = requestAnimationFrame(tick);
    };
    anim = requestAnimationFrame(tick);
  };

  /** Runs a cell in the browser, yielding to the page between steps. */
  const compute = (cell: Cell): Promise<Trajectory | null> => {
    const key = cellKey(cell);
    const known = runs.get(key);
    if (known) return Promise.resolve(known);
    let job = pending.get(key);
    if (job) return job;
    job = (async () => {
      let net: Net;
      try {
        readout.textContent = "Loading the trained network…";
        net = await fetchNet(src);
      } catch (err) {
        readout.textContent = "The trained network didn't load, so this run can't play.";
        console.error(err);
        return null;
      }
      const n = N_REVERSE;
      const s = sampler(net, startNoise, cell.steps, etaOf(cell.sampler), ab, noiseFor(seed));
      const t0 = performance.now();
      let last = t0;
      while (s.step()) {
        if (!alive) return null;
        if (performance.now() - last > 30) {
          if (cellKey(selected) === key) readout.textContent = `Running the network in your browser: step ${fmt(s.trajectory.states.length - 1)} of ${fmt(cell.steps)}…`;
          await yieldToPage();
          last = performance.now();
        }
      }
      const ms = performance.now() - t0;
      runs.set(key, s.trajectory);
      if (cellKey(selected) === key) timing.textContent = `${fmt(cell.steps)} network call${cell.steps === 1 ? "" : "s"} on ${n} points took ${ms < 100 ? "under 0.1" : num(ms / 1000, 1)} s in your browser.`;
      // A cell the build could not run gets its thumbnail now.
      const svg = cells.find((c) => c.value === key)?.querySelector("svg");
      if (svg?.querySelector(".dfs-wait")) {
        for (const t of svg.querySelectorAll(".dfs-wait")) t.remove();
        svg.insertAdjacentHTML("beforeend", thumbDots(s.trajectory.states[cell.steps]));
      }
      return s.trajectory;
    })();
    pending.set(key, job);
    job.finally(() => pending.delete(key));
    return job;
  };

  const choose = async (cell: Cell) => {
    stop();
    selected = cell;
    done = 0;
    schedule();
    const run = await compute(cell);
    if (!run || !alive || cellKey(selected) !== cellKey(cell)) return;
    play();
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button.dfs-cell");
    if (!b || b.disabled) return;
    void choose(parseCell(b.value));
  };

  // The timeline: the state nearest the pointer, or one state per arrow key.
  const nearest = (x: number): number => {
    const k = selected.steps;
    const t = timesteps(k);
    let best = 0;
    for (let j = 1; j <= k; j++) if (Math.abs(tlX(stateT(k, j, t)) - x) < Math.abs(tlX(stateT(k, best, t)) - x)) best = j;
    return best;
  };
  let dragging = false;
  const scrubTo = (e: PointerEvent) => {
    if (!runs.has(cellKey(selected))) return;
    const p = svgPoint(tl, e);
    if (!p) return;
    stop();
    done = nearest(Math.max(TL.pad, Math.min(TL.W - TL.pad, p.x)));
    schedule();
  };
  const onDown = (e: PointerEvent) => {
    dragging = true;
    tl.setPointerCapture(e.pointerId);
    scrubTo(e);
  };
  const onMove = (e: PointerEvent) => dragging && scrubTo(e);
  const onUp = () => (dragging = false);
  const onKey = (e: KeyboardEvent) => {
    const k = selected.steps;
    const big = Math.max(1, Math.round(k / 10));
    const moves: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: big, PageDown: -big };
    let next: number;
    if (e.key in moves) next = done + moves[e.key];
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = k;
    else return;
    e.preventDefault();
    if (!runs.has(cellKey(selected))) return;
    stop();
    done = Math.max(0, Math.min(k, next));
    schedule();
  };
  const onCheck = () => schedule();

  figure.addEventListener("click", onClick);
  tl.addEventListener("pointerdown", onDown);
  tl.addEventListener("pointermove", onMove);
  tl.addEventListener("pointerup", onUp);
  tl.addEventListener("keydown", onKey);
  check.addEventListener("change", onCheck);
  enableControls(figure);
  tl.setAttribute("tabindex", "0");
  tl.removeAttribute("aria-disabled");

  // Load the network and run the opening cell once the figure is near; play
  // it only if the build could not show its result.
  let started = false;
  const opened = selected;
  const stopWatching = whenVisible(figure, (visible) => {
    if (!visible || started) return;
    started = true;
    const shownAtBuild = done === opened.steps;
    void compute(opened).then((run) => {
      if (!run || !alive || cellKey(selected) !== cellKey(opened)) return;
      if (shownAtBuild) schedule();
      else play();
    });
  });

  return () => {
    alive = false;
    stop();
    cancel();
    stopWatching();
    figure.removeEventListener("click", onClick);
    tl.removeEventListener("pointerdown", onDown);
    tl.removeEventListener("pointermove", onMove);
    tl.removeEventListener("pointerup", onUp);
    tl.removeEventListener("keydown", onKey);
    check.removeEventListener("change", onCheck);
  };
}
