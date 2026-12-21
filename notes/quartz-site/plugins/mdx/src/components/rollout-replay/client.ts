// Browser side of the rollout replay: steps through the recorded writes with the slider, the arrow buttons or
// the slider's arrow keys, and redraws the lanes, the write sentence and the object board.

import { enableControls, frameScheduler, instancePrefix, lookup } from "../../shared/dom";
import { bodyHtml, range, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rr");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const lanes = parts.part("lanes");
  const status = parts.part("status");
  const board = parts.part("board");
  const slider = parts.input("at");
  const out = parts.output("at");
  status.id = instancePrefix("rr-status");
  slider.setAttribute("aria-describedby", status.id);
  const [from, to] = range(s.phase);
  const n = to - from;

  const draw = () => {
    const b = bodyHtml(s);
    lanes.innerHTML = b.lanes;
    status.innerHTML = b.status;
    board.innerHTML = b.board;
    slider.value = String(b.i + 1);
    out.textContent = String(b.i + 1);
  };
  const sched = frameScheduler(draw);
  const go = (i: number) => {
    s.at = Math.max(0, Math.min(n - 1, i));
    sched.schedule();
  };
  const onClick = (e: Event) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!btn || !figure.contains(btn)) return;
    if (btn.name === "prev") go(s.at - 1);
    else if (btn.name === "next") go(s.at + 1);
    else if (btn.name === "first") go(0);
    else if (btn.name === "last") go(n - 1);
  };
  const onInput = () => go(Number(slider.value) - 1);
  const controls = parts.part("controls");
  controls.addEventListener("click", onClick);
  slider.addEventListener("input", onInput);
  enableControls(figure);
  return () => {
    sched.cancel();
    controls.removeEventListener("click", onClick);
    slider.removeEventListener("input", onInput);
  };
}
