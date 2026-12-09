// Browser side of the Coda client modify log stepper. Every step is
// recomputed from the scenario by viewAt, so Back and the optimizations
// toggle need no saved states.

import { presets, startPreset, viewAt } from "./model";
import { count, logRows, phases, serverRows, tally } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.codcm");
  if (!figure) return () => {};
  const sc = presets[startPreset(figure.dataset.preset)];
  const box = figure.querySelector<HTMLInputElement>('input[name="opts"]')!;
  const button = (name: string) => figure.querySelector<HTMLButtonElement>(`button[name="${name}"]`)!;
  const part = (name: string) => figure.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
  let step = 0;

  const draw = () => {
    const v = viewAt(sc, step, box.checked);
    const active = document.activeElement as HTMLButtonElement | null;
    const focused = active && figure.contains(active) && active.matches(".codcm-bar button") ? active.name : null;
    part("count").textContent = count(v);
    part("phases").innerHTML = phases(v);
    part("status").textContent = v.text;
    part("status").dataset.tone = v.tone;
    part("log").innerHTML = logRows(v);
    part("server").innerHTML = serverRows(v.server);
    part("tally").innerHTML = tally(v);
    button("next").disabled = step >= v.total;
    button("end").disabled = step >= v.total;
    button("back").disabled = step === 0;
    button("reset").disabled = step === 0;
    if (focused && button(focused).disabled) button(step === 0 ? "next" : "back").focus();
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>(".codcm-bar button");
    if (!b) return;
    const total = sc.steps.length + 3;
    if (b.name === "next") step = Math.min(total, step + 1);
    else if (b.name === "back") step = Math.max(0, step - 1);
    else if (b.name === "end") step = total;
    else if (b.name === "reset") step = 0;
    draw();
  };
  const onChange = () => draw();
  const onSubmit = (event: Event) => event.preventDefault();

  figure.addEventListener("click", onClick);
  box.addEventListener("change", onChange);
  figure.addEventListener("submit", onSubmit);
  box.disabled = false;
  for (const b of figure.querySelectorAll<HTMLButtonElement>(".codcm-bar button")) b.disabled = false;
  draw();

  return () => {
    figure.removeEventListener("click", onClick);
    box.removeEventListener("change", onChange);
    figure.removeEventListener("submit", onSubmit);
  };
}
