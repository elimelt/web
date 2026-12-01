// Browser side of the congestion window figure: the controls change the
// setting, and the trace, phase strips and readout are recomputed by the
// simulation in model.ts.

import { enableControls, frameScheduler, instancePrefix, lookup } from "../../shared/dom";
import {
  chart,
  initialState,
  legend,
  LOSS_STEPS,
  lossText,
  NARROW_PX,
  readout,
  RTT_STEPS,
  SSTHRESH_STEPS,
  ssthreshText,
  W,
  W_NARROW,
  type Show,
} from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.tc");
  if (!figure) return () => {};
  const { part, output } = lookup(figure);
  const form = figure.querySelector<HTMLFormElement>("form.tc-controls")!;
  const s = initialState({ preset: figure.dataset.preset, seconds: figure.dataset.seconds });
  const idp = instancePrefix("tcc");

  const sync = () => {
    for (const b of form.querySelectorAll<HTMLButtonElement>('button[name="show"]')) {
      b.setAttribute("aria-pressed", String(b.value === s.show));
    }
    form.querySelector<HTMLButtonElement>('button[name="timeout"]')!.setAttribute("aria-pressed", String(s.timeout));
    output("rtt-out").value = `${s.rttMs} ms`;
    output("loss-out").value = lossText(s.lossRate);
    output("ssthresh-out").value = ssthreshText(s.ssthresh0);
  };
  const { schedule, cancel } = frameScheduler(() => {
    sync();
    const w = figure.clientWidth < NARROW_PX ? W_NARROW : W;
    part("chart").innerHTML = chart(s, w, idp);
    part("legend").innerHTML = legend(s);
    part("readout").innerHTML = readout(s);
  });

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "show") s.show = b.value as Show;
    else if (b.name === "timeout") s.timeout = !s.timeout;
    else return;
    schedule();
  };
  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement;
    const v = Number(el.value);
    if (el.name === "rtt") s.rttMs = RTT_STEPS[v];
    else if (el.name === "loss") s.lossRate = LOSS_STEPS[v];
    else if (el.name === "ssthresh") s.ssthresh0 = SSTHRESH_STEPS[v];
    else return;
    schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();

  // The build renders the wide layout; a narrow figure redraws with a
  // narrower coordinate system so the labels stay legible.
  let narrow = false;
  const ro = new ResizeObserver(() => {
    const now = figure.clientWidth < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      schedule();
    }
  });
  ro.observe(figure);

  enableControls(figure);
  figure.addEventListener("click", onClick);
  form.addEventListener("input", onInput);
  form.addEventListener("submit", onSubmit);
  return () => {
    cancel();
    ro.disconnect();
    figure.removeEventListener("click", onClick);
    form.removeEventListener("input", onInput);
    form.removeEventListener("submit", onSubmit);
  };
}
