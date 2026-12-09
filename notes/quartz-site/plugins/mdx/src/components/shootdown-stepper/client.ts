// Browser side of the TLB shootdown stepper. The frames of the whole sequence
// come from build(); Step moves to the next one, Reset to the first, and a
// change to any CPU's starting state rebuilds the sequence from frame 0.

import { enableControls, lookup } from "../../shared/dom";
import { PRESETS, build, isRemote, type Frame, type Remote } from "./model";
import { counts, cpu, memory } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.tlbsd");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const preset = PRESETS[figure.dataset.preset ?? "mixed"] ?? PRESETS.mixed;
  const selects = [1, 2, 3].map((i) => {
    const s = figure.querySelector<HTMLSelectElement>(`select[name="cpu${i}"]`);
    if (!s) throw new Error(`figure has no select cpu${i}`);
    return s;
  });
  // Browsers may restore a select's value on reload, so read the current values.
  const remotes = (): Remote[] => selects.map((s, i) => (isRemote(s.value) ? s.value : preset[i]));

  let frames: Frame[] = build(remotes());
  let step = 0;

  const draw = () => {
    const f = frames[step];
    f.cpus.forEach((_, i) => {
      part(`cpu${i}`).innerHTML = cpu(f, i);
    });
    part("mem").innerHTML = memory(f);
    part("counts").innerHTML = counts(f, step, frames.length);
    part("event").textContent = f.text;
    button("step").disabled = step >= frames.length - 1;
    button("reset").disabled = step === 0;
  };

  const onClick = (ev: Event) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    if (b.name === "step" && step < frames.length - 1) step++;
    else if (b.name === "reset") step = 0;
    draw();
  };
  const onChange = () => {
    frames = build(remotes());
    step = 0;
    draw();
  };

  figure.addEventListener("click", onClick);
  for (const s of selects) s.addEventListener("change", onChange);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    for (const s of selects) s.removeEventListener("change", onChange);
  };
}
