// Browser side of the padding-packing figure: click a clip, then another clip
// in a different batch, to swap them. Each redraw recomputes every batch's
// padded length and time from the measured cost curve.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { queue, sortedPacking } from "./model";
import { arrival, initialState, rows, totals, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.pad-packing");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let s: State = initialState();
  let status = "";

  const draw = () => {
    const focused = (document.activeElement as Element | null)?.closest?.("[data-clip]")?.getAttribute("data-clip");
    part("rows").innerHTML = rows(s);
    part("totals").innerHTML = totals(s);
    part("status").textContent = status;
    enableControls(part("rows"));
    if (focused) part("rows").querySelector<HTMLElement>(`[data-clip="${focused}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const where = (clip: number): [number, number] => {
    for (let b = 0; b < s.batches.length; b++) {
      const j = s.batches[b].indexOf(clip);
      if (j >= 0) return [b, j];
    }
    return [-1, -1];
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const lane = target.closest<HTMLElement>("[data-clip]");
    const button = target.closest<HTMLButtonElement>("button[name]");
    if (lane) {
      const clip = Number(lane.dataset.clip);
      if (s.selected === null) {
        s.selected = clip;
        status = `${s.durations[clip].toFixed(1)} s selected. Pick a clip in another batch to swap with.`;
      } else if (s.selected === clip) {
        s.selected = null;
        status = "";
      } else {
        const [b1, j1] = where(s.selected);
        const [b2, j2] = where(clip);
        if (b1 === b2) {
          s.selected = clip;
          status = `Same batch. ${s.durations[clip].toFixed(1)} s selected instead.`;
        } else {
          const batches = s.batches.map((b) => [...b]);
          batches[b1][j1] = clip;
          batches[b2][j2] = s.selected;
          s = { ...s, batches, selected: null };
          status = "";
        }
      }
    } else if (button?.name === "arrival") {
      s = { ...s, batches: arrival(s.durations.length), selected: null };
      status = "";
    } else if (button?.name === "sorted") {
      s = { ...s, batches: sortedPacking(s.durations), selected: null };
      status = "";
    } else if (button?.name === "new") {
      const seed = s.seed + 1;
      s = { seed, durations: queue(seed), batches: arrival(s.durations.length), selected: null };
      status = "";
    } else return;
    schedule();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" && s.selected !== null) {
      s.selected = null;
      status = "";
      schedule();
    }
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    cancel();
  };
}
