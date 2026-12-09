// Browser side of the Windows page-list simulation: the memory and working set
// sliders (side-by-side preset) or the standby-policy buttons (after-lunch
// preset) rerun the simulation and redraw the chart and the readout.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { capLabel, capText, lunchChart, lunchReadout, mib, runLunch, runSide, sideChart, sideReadout, SIDE } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.winmm");
  if (!figure) return () => {};
  const { input, output, part } = lookup(figure);
  const cleanups: (() => void)[] = [];

  if (figure.dataset.preset === "lunch") {
    const buttons = [...figure.querySelectorAll<HTMLButtonElement>("button[data-config]")];
    // Rerunning a configuration costs a few milliseconds; keep the results.
    const results = new Map<string, ReturnType<typeof runLunch>>();
    let key = figure.dataset.config ?? "fifo";
    const draw = () => {
      let res = results.get(key);
      if (!res) {
        res = runLunch(key);
        results.set(key, res);
      }
      part("chart").innerHTML = lunchChart(key, res);
      part("readout").innerHTML = lunchReadout(res);
    };
    const { schedule, cancel } = frameScheduler(draw);
    const pick = (e: Event) => {
      const b = e.currentTarget as HTMLButtonElement;
      key = b.dataset.config ?? key;
      for (const o of buttons) o.setAttribute("aria-pressed", String(o === b));
      schedule();
    };
    for (const b of buttons) b.addEventListener("click", pick);
    cleanups.push(() => {
      for (const b of buttons) b.removeEventListener("click", pick);
      cancel();
    });
  } else {
    const frames = input("frames");
    const cap = input("cap");
    const draw = () => {
      const f = Number(frames.value);
      const c = SIDE.caps[Number(cap.value)] ?? 0;
      output("frames-out").value = mib(f);
      frames.setAttribute("aria-valuetext", mib(f));
      output("cap-out").value = capLabel(c);
      cap.setAttribute("aria-valuetext", capText(c));
      const res = runSide(f, c);
      part("chart").innerHTML = sideChart(f, c, res);
      part("readout").innerHTML = sideReadout(res);
    };
    const { schedule, cancel } = frameScheduler(draw);
    frames.addEventListener("input", schedule);
    cap.addEventListener("input", schedule);
    // The browser may have restored slider positions on reload.
    if (Number(frames.value) !== SIDE.frames.start || Number(cap.value) !== SIDE.capStart) schedule();
    cleanups.push(() => {
      frames.removeEventListener("input", schedule);
      cap.removeEventListener("input", schedule);
      cancel();
    });
  }
  enableControls(figure);
  return () => {
    for (const c of cleanups) c();
  };
}
