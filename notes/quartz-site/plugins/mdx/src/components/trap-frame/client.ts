// Browser side of the trap-frame figure: Back and Next move one step, and
// each step's button on the lanes jumps to it.

import { enableControls, lookup } from "../../shared/dom";
import { presetKey, steps } from "./model";
import { cpu, frame, lanes, position, where } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.tf");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const all = steps(presetKey(figure.dataset.preset));
  const back = button("back");
  const next = button("next");
  const pos = output("pos");
  let at = 0;

  const draw = () => {
    const s = all[at];
    part("lanes").innerHTML = lanes(all, at);
    for (const b of part("lanes").querySelectorAll<HTMLButtonElement>("button")) b.disabled = false;
    part("where").innerHTML = where(s);
    part("cpu").innerHTML = cpu(s);
    part("frame").innerHTML = frame(s);
    part("text").textContent = s.text;
    pos.value = position(at, all.length);
    back.disabled = at === 0;
    next.disabled = at === all.length - 1;
  };
  const go = (i: number) => {
    at = Math.max(0, Math.min(all.length - 1, i));
    draw();
  };
  const onBack = () => go(at - 1);
  const onNext = () => go(at + 1);
  const onLane = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button[data-step]");
    if (b) {
      go(Number(b.dataset.step));
      part("lanes").querySelector<HTMLButtonElement>(`button[data-step="${at}"]`)?.focus();
    }
  };

  back.addEventListener("click", onBack);
  next.addEventListener("click", onNext);
  part("lanes").addEventListener("click", onLane);
  enableControls(figure);
  draw();
  return () => {
    back.removeEventListener("click", onBack);
    next.removeEventListener("click", onNext);
    part("lanes").removeEventListener("click", onLane);
  };
}
