// Browser side of the work-stealing stepper: reruns the simulation when the
// worker count, n or the victim seed changes, and moves the shown tick with
// the slider, the step buttons, Play, or a click on the timeline.

import { enableControls, frameScheduler, lookup, svgPoint, whenVisible } from "../../shared/dom";
import type { Run } from "./model";
import { initialTick, runFor, snapshotHtml, statsHtml, timelineHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.wss");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const chart = parts.part("chart");
  const snap = parts.part("snap");
  const stats = parts.part("stats");
  const tickInput = parts.input("tick");
  const play = parts.button("play");
  let run: Run = runFor(s);
  let t = Number(tickInput.value);
  let timer = 0;

  const showTick = () => {
    tickInput.max = String(run.T);
    tickInput.value = String(t);
    parts.output("tick").textContent = String(t);
    const cursor = chart.querySelector<SVGLineElement>('[data-part="cursor"]');
    if (cursor) {
      const cx = t <= 0 ? "0" : (((t - 0.5) / run.T) * 1000).toFixed(2);
      cursor.setAttribute("x1", cx);
      cursor.setAttribute("x2", cx);
    }
    snap.innerHTML = snapshotHtml(run, t);
  };
  const redrawAll = frameScheduler(() => {
    chart.innerHTML = timelineHtml(run, t);
    stats.innerHTML = statsHtml(run);
    showTick();
  });
  const redrawTick = frameScheduler(showTick);

  const stop = () => {
    if (timer) window.clearInterval(timer);
    timer = 0;
    play.textContent = "Play";
  };
  const rerun = () => {
    stop();
    run = runFor(s);
    t = initialTick(run);
    redrawAll.schedule();
  };
  const setTick = (v: number) => {
    t = Math.max(0, Math.min(run.T, Math.round(v)));
    redrawTick.schedule();
  };

  const onSlider = (name: "P" | "n") => () => {
    const v = Number(parts.input(name).value);
    parts.output(name).textContent = String(v);
    s[name] = v;
    rerun();
  };
  const onP = onSlider("P");
  const onN = onSlider("n");
  const onSeed = () => {
    s.seed = (s.seed % 999) + 1;
    rerun();
  };
  const onTick = () => {
    stop();
    setTick(Number(tickInput.value));
  };
  const onBack = () => {
    stop();
    setTick(t - 1);
  };
  const onFwd = () => {
    stop();
    setTick(t + 1);
  };
  const onPlay = () => {
    if (timer) return stop();
    if (t >= run.T) t = 0;
    play.textContent = "Pause";
    const per = Math.max(30, Math.min(250, 12000 / run.T));
    timer = window.setInterval(() => {
      if (t >= run.T) return stop();
      setTick(t + 1);
    }, per);
  };
  const onChartClick = (e: MouseEvent) => {
    const svg = chart.querySelector<SVGSVGElement>("svg");
    if (!svg) return;
    const p = svgPoint(svg, e);
    if (!p) return;
    stop();
    setTick(Math.ceil((p.x / 1000) * run.T));
  };

  const listeners: [EventTarget, string, EventListener][] = [
    [parts.input("P"), "input", onP],
    [parts.input("n"), "input", onN],
    [parts.button("seed"), "click", onSeed],
    [tickInput, "input", onTick],
    [parts.button("back"), "click", onBack],
    [parts.button("fwd"), "click", onFwd],
    [play, "click", onPlay],
    [chart, "click", onChartClick as EventListener],
  ];
  for (const [el, ev, fn] of listeners) el.addEventListener(ev, fn);
  const unwatch = whenVisible(figure, (visible) => {
    if (!visible) stop();
  });
  enableControls(figure);
  return () => {
    stop();
    unwatch();
    redrawAll.cancel();
    redrawTick.cancel();
    for (const [el, ev, fn] of listeners) el.removeEventListener(ev, fn);
  };
}
