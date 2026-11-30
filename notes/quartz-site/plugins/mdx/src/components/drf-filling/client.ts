// Browser side of the progressive filling figure: step through the grants,
// switch the policy, and edit the cluster and the per-task demands.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import type { Policy } from "./model";
import { chart, initialState, narration, recompute, results, stepLabel } from "./render";

const clampInt = (v: string, lo: number, hi: number, fallback: number) => {
  const x = Math.round(Number(v));
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fallback;
};

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.df");
  if (!figure) return () => {};
  const { part, button, output, input } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="policy"]')!;
  const state = initialState({ preset: figure.dataset.preset });

  const draw = () => {
    part("chart").innerHTML = chart(state);
    results(state).forEach((html, i) => (part(`res${i}`).innerHTML = html));
    part("narration").innerHTML = narration(state);
    output("step").value = stepLabel(state);
    const total = state.run.steps.length;
    button("first").disabled = button("prev").disabled = state.step === 0;
    button("next").disabled = button("last").disabled = state.step === total;
  };
  const scheduler = frameScheduler(draw);

  const readInputs = () => {
    const { inst } = state;
    inst.cap[0] = clampInt(input("c0").value, 1, 64, inst.cap[0]);
    inst.cap[1] = clampInt(input("c1").value, 1, 128, inst.cap[1]);
    inst.users.forEach((u, i) => {
      u.demand[0] = clampInt(input(`d${i}0`).value, 0, 64, u.demand[0]);
      u.demand[1] = clampInt(input(`d${i}1`).value, 0, 128, u.demand[1]);
    });
    state.policy = select.value as Policy;
    recompute(state);
    scheduler.schedule();
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const total = state.run.steps.length;
    if (b.name === "first") state.step = 0;
    else if (b.name === "prev") state.step = Math.max(0, state.step - 1);
    else if (b.name === "next") state.step = Math.min(total, state.step + 1);
    else if (b.name === "last") state.step = total;
    else return;
    draw();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("input", readInputs);
  figure.addEventListener("change", readInputs);
  enableControls(figure);
  draw();
  return () => {
    scheduler.cancel();
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("input", readInputs);
    figure.removeEventListener("change", readInputs);
  };
}
