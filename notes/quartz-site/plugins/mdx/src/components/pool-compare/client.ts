// Browser side of the pool-compare figure: the server-count, service and
// statistic buttons, the load slider and the reseed button. Changing the
// server count, the service or the seed reruns the simulation sweep, one load
// per task so the page stays responsive; the chart keeps the previous
// selection until the new sweep is complete.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { num } from "../../shared/format";
import { LOADS, loadSeed, serversFor, serviceFor, simulate, type SimResult, JOBS } from "./model";
import { cachedSim, chart, initialState, legend, loadText, marks, measuredLine, metricFor, readout, seedLine, type State, storeSim } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.poolq");
  if (!figure) return () => {};
  const { input, output, part, button } = lookup(figure);
  const slider = input("load");
  const reseed = button("reseed");
  const want = initialState({
    servers: Number(figure.dataset.servers),
    dist: figure.dataset.dist,
    metric: figure.dataset.metric,
    seed: Number(figure.dataset.seed),
  });
  // the state the chart shows; it lags `want` while a sweep runs
  let shown: State = { ...want };
  let shownSim: SimResult[] | undefined;
  let timer = 0;
  let job: { st: State; out: SimResult[] } | null = null;

  const draw = () => {
    // the browser may restore the slider's position on reload or Back
    want.sel = Math.min(Math.max(Number(slider.value) || 0, 0), LOADS.length - 1);
    const rho = num(LOADS[want.sel], 2);
    output("load-out").value = rho;
    slider.setAttribute("aria-valuetext", loadText(want.sel));
    const ready = cachedSim(want);
    if (ready) {
      shown = { ...want };
      shownSim = ready;
    } else {
      shown = { ...shown, sel: want.sel, metric: want.metric };
      start();
    }
    // While a new sweep runs, the chart, table and key still describe the
    // previous servers, service or seed: dim them and mark them busy.
    const stale = shown.c !== want.c || shown.svc !== want.svc || shown.seed !== want.seed;
    figure.dataset.stale = String(stale);
    for (const name of ["legend", "marks", "chart", "readout", "measured"]) part(name).setAttribute("aria-busy", String(stale));
    if (!shownSim) return;
    part("legend").innerHTML = legend(shown.c);
    part("marks").innerHTML = marks(shown);
    part("chart").innerHTML = chart(shown, shownSim);
    part("readout").innerHTML = readout(shown, shownSim);
    part("measured").innerHTML = measuredLine(shown);
    part("seed").textContent = seedLine(want.seed, job ? job.out.length : LOADS.length);
  };
  const { schedule, cancel } = frameScheduler(draw);

  function step() {
    timer = 0;
    if (!job) return;
    const { st, out } = job;
    const i = out.length;
    out.push(simulate(st.svc, st.c, LOADS[i], JOBS, loadSeed(st.seed, st.c, i)));
    if (out.length === LOADS.length) {
      storeSim(st, out);
      job = null;
      schedule();
    } else {
      part("seed").textContent = seedLine(st.seed, out.length);
      timer = window.setTimeout(step, 0);
    }
  }
  function start() {
    if (job && job.st.c === want.c && job.st.svc === want.svc && job.st.seed === want.seed) return;
    job = { st: { ...want }, out: [] };
    if (!timer) timer = window.setTimeout(step, 0);
  }

  const groups: [string, (v: string) => void][] = [
    ["servers", (v) => (want.c = serversFor(v))],
    ["dist", (v) => (want.svc = serviceFor(v))],
    ["metric", (v) => (want.metric = metricFor(v))],
  ];
  const off: (() => void)[] = [];
  for (const [attr, set] of groups) {
    const buttons = [...figure.querySelectorAll<HTMLButtonElement>(`button[data-${attr}]`)];
    for (const b of buttons) {
      const onClick = () => {
        set(b.dataset[attr] ?? "");
        for (const o of buttons) o.setAttribute("aria-pressed", String(o === b));
        schedule();
      };
      b.addEventListener("click", onClick);
      off.push(() => b.removeEventListener("click", onClick));
    }
  }
  const onReseed = () => {
    want.seed += 1;
    schedule();
  };
  reseed.addEventListener("click", onReseed);
  slider.addEventListener("input", schedule);
  enableControls(figure);
  // the build-time markup already shows the initial sweep; recompute it in the
  // background so the slider and the statistic buttons can redraw
  start();
  return () => {
    for (const f of off) f();
    reseed.removeEventListener("click", onReseed);
    slider.removeEventListener("input", schedule);
    if (timer) window.clearTimeout(timer);
    job = null;
    cancel();
  };
}
