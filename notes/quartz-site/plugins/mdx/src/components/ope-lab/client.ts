// Browser side of the off-policy evaluation figure. The build already drew the
// default setting. Each change starts a new batch of simulated logs, which is
// evaluated a few logs per frame so a large setting never blocks the page; the
// strips and the table fill in as the logs arrive.

import { enableControls, lookup } from "../../shared/dom";
import { mulberry32 } from "../../shared/random";
import data from "../../../../../../content/ml/recommender-systems/bias-and-marketplace-effects-experiments/ope-digits.json";
import { EPS_STEPS, loadProblem, N_STEPS, REPS, Run, seedFor, type Data } from "./model";
import { epsText, plot, plotLabel, readout, sliderText, table } from "./render";

const BUDGET_MS = 14;

export function mount(root: HTMLElement): () => void {
  const fig = root.querySelector<HTMLElement>("figure.ope");
  if (!fig) return () => {};
  const { part, input, output, button } = lookup(fig);
  const eps = input("eps");
  const nIn = input("n");
  const rerun = button("rerun");
  const P = loadProblem(data as Data);
  let seed = 1;
  let run: Run | null = null;
  let raf = 0;

  const draw = () => {
    if (!run) return;
    const sim = run.result();
    part("readout").innerHTML = readout(sim, REPS);
    const pl = part("plot");
    pl.innerHTML = plot(sim);
    pl.setAttribute("aria-label", plotLabel(sim));
    part("table").innerHTML = table(sim);
  };

  const tick = () => {
    raf = 0;
    if (!run) return;
    const t0 = performance.now();
    let finished = false;
    while (!finished && performance.now() - t0 < BUDGET_MS) finished = run.step(1);
    draw();
    if (!finished) raf = requestAnimationFrame(tick);
  };

  const start = () => {
    const ei = Number(eps.value);
    const ni = Number(nIn.value);
    output("eps-out").textContent = epsText(EPS_STEPS[ei]);
    output("n-out").textContent = N_STEPS[ni].toLocaleString("en-US");
    eps.setAttribute("aria-valuetext", sliderText("eps", ei));
    nIn.setAttribute("aria-valuetext", sliderText("n", ni));
    run = new Run(P, EPS_STEPS[ei], N_STEPS[ni], REPS, mulberry32(seedFor(ei, ni, seed)));
    if (!raf) raf = requestAnimationFrame(tick);
  };

  const onRerun = () => {
    seed = (seed + 1) | 0;
    start();
  };

  eps.addEventListener("input", start);
  nIn.addEventListener("input", start);
  rerun.addEventListener("click", onRerun);
  enableControls(fig);

  return () => {
    if (raf) cancelAnimationFrame(raf);
    run = null;
    eps.removeEventListener("input", start);
    nIn.removeEventListener("input", start);
    rerun.removeEventListener("click", onRerun);
  };
}
