// Browser side of the openat sensor figure: the scenario and direction
// toggles and the write slider redraw the simulated timeline and its outcome
// table; the run buttons redraw the measured bars.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import type { Ch } from "./model";
import { measuredBars, outcomeHtml, timelineSvg, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.snr");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const { part } = lookup(figure);
  const hasTimeline = s.show !== "measured";
  const hasMeasured = s.show !== "timeline";
  const slider = hasTimeline ? figure.querySelector<HTMLInputElement>('input[name="write"]') : null;
  const out = hasTimeline ? figure.querySelector<HTMLOutputElement>('output[name="write"]') : null;
  const pressed = (name: string, on: boolean) => figure.querySelector(`button[name="${name}"]`)?.setAttribute("aria-pressed", String(on));

  const syncTimeline = () => {
    if (!hasTimeline || !slider || !out) return;
    pressed("sc-race", s.scenario === "race");
    pressed("sc-fault", s.scenario === "fault");
    pressed("dir-a", s.from === "a");
    pressed("dir-b", s.from === "b");
    // the fault scenario has no writer, so the slider has nothing to move
    slider.disabled = s.scenario === "fault";
    out.textContent = s.scenario === "fault" ? "no writer" : `t = ${s.write}`;
  };

  let drawTimeline = false, drawMeasured = false;
  const sched = frameScheduler(() => {
    if (drawTimeline) {
      part("timeline").innerHTML = timelineSvg(s);
      part("outcome").innerHTML = outcomeHtml(s);
    }
    if (drawMeasured) {
      part("bars").innerHTML = measuredBars(s);
      part("rangekey").hidden = s.run !== "median";
      ["median", 1, 2, 3, 4, 5].forEach((r) => pressed(`run-${r}`, s.run === r));
    }
    drawTimeline = drawMeasured = false;
  });

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const n = b.name;
    if (n === "sc-race" || n === "sc-fault") s.scenario = n === "sc-race" ? "race" : "fault";
    else if (n === "dir-a" || n === "dir-b") s.from = n.slice(4) as Ch;
    else if (n.startsWith("run-")) {
      const r = n.slice(4);
      s.run = r === "median" ? "median" : Number(r);
      drawMeasured = true;
      sched.schedule();
      return;
    } else return;
    syncTimeline();
    drawTimeline = true;
    sched.schedule();
  };
  const onInput = () => {
    if (!slider) return;
    s.write = Number(slider.value);
    syncTimeline();
    drawTimeline = true;
    sched.schedule();
  };

  figure.addEventListener("click", onClick);
  slider?.addEventListener("input", onInput);
  enableControls(figure);
  syncTimeline();
  return () => {
    figure.removeEventListener("click", onClick);
    slider?.removeEventListener("input", onInput);
    sched.cancel();
  };
}
