// Browser side of the datapath figure: step one clock cycle back or forward,
// reset to the first cycle, or play the program through to ebreak.

import { enableControls, frameScheduler, lookup, prefersReducedMotion } from "../../shared/dom";
import { trace } from "./model";
import { counter, datapathSvg, decodeStrip, listing, signals, state, status, values } from "./render";

const STEP_MS = 900;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rvd");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const t = trace();
  const last = t.cycles.length - 1;
  let k = Math.min(Number(figure.dataset.start ?? 0) || 0, last);
  let timer = 0;
  const play = button("play");
  const cleanups: (() => void)[] = [];

  const keepCurrentVisible = () => {
    const box = part("listing");
    const row = box.querySelector<HTMLElement>(".rvd-cur");
    if (!row) return;
    const top = row.offsetTop;
    if (top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = Math.max(0, top - box.clientHeight / 3);
    }
  };

  const draw = () => {
    const c = t.cycles[k];
    part("count").textContent = counter(t, k);
    part("listing").innerHTML = listing(t, k);
    part("decode").innerHTML = decodeStrip(c);
    part("signals").innerHTML = signals(c);
    part("svg").innerHTML = datapathSvg(c);
    part("values").innerHTML = values(c);
    part("state").innerHTML = state(t, k);
    part("status").innerHTML = status(c);
    play.textContent = timer ? "Pause" : "Play";
    keepCurrentVisible();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const stop = () => {
    if (timer) window.clearInterval(timer);
    timer = 0;
  };
  const on = (el: HTMLElement, ev: string, fn: () => void) => {
    el.addEventListener(ev, fn);
    cleanups.push(() => el.removeEventListener(ev, fn));
  };

  on(button("step"), "click", () => {
    stop();
    k = k >= last ? 0 : k + 1;
    schedule();
  });
  on(button("back"), "click", () => {
    stop();
    k = Math.max(0, k - 1);
    schedule();
  });
  on(button("reset"), "click", () => {
    stop();
    k = 0;
    schedule();
  });
  on(play, "click", () => {
    if (timer) {
      stop();
    } else {
      if (k >= last) k = 0;
      timer = window.setInterval(
        () => {
          k += 1;
          if (k >= last) stop();
          schedule();
        },
        prefersReducedMotion() ? STEP_MS * 2 : STEP_MS,
      );
    }
    schedule();
  });

  enableControls(figure);
  keepCurrentVisible();
  return () => {
    stop();
    cancel();
    for (const c of cleanups) c();
  };
}
