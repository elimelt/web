// Browser side of the hol-loss figure: a packet in the strip loses that
// packet (selecting it again restores it), and the buttons choose the round
// trip and the server's scheduling. The strip, timelines and readout are
// redrawn with the build's functions.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { droppable } from "./model";
import { chart, config, readout, type State, strip } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.hl");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const ds = figure.dataset;
  const s: State = {
    rtt: Number(ds.rtt),
    sched: ds.sched === "sequential" ? "sequential" : "interleaved",
    drop: ds.drop === "none" ? null : Number(ds.drop),
  };
  const stripEl = part("strip");
  const buttons = [...figure.querySelectorAll<HTMLButtonElement>(".hl-group button")];

  const enableStrip = () => {
    for (const b of stripEl.querySelectorAll<HTMLButtonElement>("button")) b.disabled = b.dataset.fixed === "1";
  };
  const { schedule, cancel } = frameScheduler(() => {
    figure.dataset.rtt = String(s.rtt);
    figure.dataset.sched = s.sched;
    figure.dataset.drop = s.drop === null ? "none" : String(s.drop);
    for (const b of buttons) {
      const on = b.dataset.rtt !== undefined ? Number(b.dataset.rtt) === s.rtt : b.dataset.sched === s.sched;
      b.setAttribute("aria-pressed", String(on));
    }
    const focused = document.activeElement instanceof HTMLButtonElement && stripEl.contains(document.activeElement)
      ? document.activeElement.dataset.i
      : undefined;
    stripEl.innerHTML = strip(s);
    enableStrip();
    if (focused !== undefined) stripEl.querySelector<HTMLButtonElement>(`button[data-i="${focused}"]`)?.focus();
    part("chart").innerHTML = chart(s);
    part("readout").innerHTML = readout(s);
  });

  const onStrip = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button[data-i]");
    if (!b || b.disabled) return;
    const i = Number(b.dataset.i);
    s.drop = s.drop === i ? null : i;
    schedule();
  };
  stripEl.addEventListener("click", onStrip);

  const cleanups: (() => void)[] = [() => stripEl.removeEventListener("click", onStrip), cancel];
  for (const b of buttons) {
    const onClick = () => {
      if (b.dataset.rtt !== undefined) s.rtt = Number(b.dataset.rtt);
      else s.sched = b.dataset.sched === "sequential" ? "sequential" : "interleaved";
      // The same packet index stays lost; it is always droppable because the
      // packet count does not change.
      if (s.drop !== null && !droppable(s.drop, config(s))) s.drop = null;
      schedule();
    };
    b.addEventListener("click", onClick);
    cleanups.push(() => b.removeEventListener("click", onClick));
  }
  enableControls(figure);
  enableStrip();
  return () => cleanups.forEach((c) => c());
}
