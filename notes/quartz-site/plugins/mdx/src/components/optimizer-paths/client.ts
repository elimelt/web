// Browser side of the optimizer paths figure: enables the method buttons and
// the two sliders, reruns the chosen optimizer on the same loss whenever one
// changes, and redraws the path, the convergence curve and the readout. The
// contours depend only on the preset, so they are drawn once, at build time.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { num } from "../../shared/format";
import { boxFor, presetById, problem, run, sliderFromStep, stepFromSlider, type MethodId } from "./model";
import { curveSvg, defaultStep, initialMethod, pathMarkup, readoutText, stepLabel } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.op");
  if (!figure) return () => {};
  const preset = presetById(figure.dataset.preset);
  const { input, output, part } = lookup(figure);
  const step = input("step");
  const beta = input("beta");
  const betaLabel = beta.closest("label");
  const buttons = Array.from(figure.querySelectorAll<HTMLButtonElement>("button[data-method]"));
  const p = problem(preset);
  const box = boxFor(p);
  let method: MethodId = initialMethod(preset, figure.dataset.method);

  const draw = () => {
    const usesBeta = method === "heavy" || method === "nesterov";
    const alpha = stepFromSlider(method, Number(step.value), p.L);
    const b = usesBeta ? Number(beta.value) : 0;
    step.disabled = method === "newton";
    beta.disabled = !usesBeta;
    betaLabel?.classList.toggle("op-off", !usesBeta);
    output("step-out").value = stepLabel(method, alpha, p.L);
    output("beta-out").value = usesBeta ? num(b, 2) : "not used";
    const r = run(p, method, alpha, b);
    part("path").innerHTML = pathMarkup(box, r);
    part("curve").innerHTML = curveSvg(r);
    part("readout").innerHTML = readoutText(method, r);
  };
  const { schedule, cancel } = frameScheduler(draw);

  const choose = (event: Event) => {
    const next = (event.currentTarget as HTMLButtonElement).dataset.method as MethodId;
    if (next === method) return;
    method = next;
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.method === method));
    if (method !== "newton") step.value = String(sliderFromStep(method, defaultStep(preset, method, p.L), p.L));
    schedule();
  };
  for (const b of buttons) b.addEventListener("click", choose);
  step.addEventListener("input", schedule);
  beta.addEventListener("input", schedule);
  enableControls(figure);
  // Back and forward navigation can restore earlier slider values.
  draw();
  return () => {
    for (const b of buttons) b.removeEventListener("click", choose);
    step.removeEventListener("input", schedule);
    beta.removeEventListener("input", schedule);
    cancel();
  };
}
