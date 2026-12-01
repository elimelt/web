// Browser side of the cache 3C figure: re-simulates the recorded trace up to
// the chosen access whenever a control changes (8,192 accesses take well
// under a millisecond), and plays it forward on request.

import { enableControls, frameScheduler, lookup, prefersReducedMotion, whenVisible } from "../../shared/dom";
import { run, trace, type Policy, type Tally } from "./model";
import { geometryText, grid, now, stateFromProps, tallies, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.c3");
  if (!figure) return () => {};
  const { part, input, output, button } = lookup(figure);
  const st: State = stateFromProps({
    trace: figure.dataset.trace,
    size: Number(figure.dataset.size),
    ways: Number(figure.dataset.ways),
    t: Number(figure.dataset.t),
  });
  const slider = input("t");
  const tOut = output("t-out");
  const play = button("play");
  const sel = (name: string) => figure.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!;
  let whole: Tally | undefined;
  let playing = false;
  let raf = 0;
  let visible = true;

  const draw = () => {
    const tr = trace(st.trace);
    if (!whole) whole = run(tr.accesses, st.cfg).sim.tally;
    const { sim, last } = run(tr.accesses, st.cfg, st.t);
    part("geom").textContent = geometryText(st.cfg);
    part("grid").innerHTML = grid(tr, sim, last);
    part("now").innerHTML = now(tr, st, sim, last);
    part("tally").innerHTML = tallies(sim.tally, whole);
    slider.max = String(tr.accesses.length);
    slider.value = String(st.t);
    tOut.value = st.t.toLocaleString("en-US");
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="trace"]')) b.setAttribute("aria-pressed", String(b.value === st.trace));
    play.textContent = playing ? "Pause" : st.t >= tr.accesses.length ? "Replay" : "Play";
  };
  const { schedule, cancel } = frameScheduler(draw);
  const reconfigure = () => {
    whole = undefined;
    schedule();
  };

  const len = () => trace(st.trace).accesses.length;
  const stop = () => {
    playing = false;
    cancelAnimationFrame(raf);
  };
  const tick = () => {
    if (!playing) return;
    if (visible) {
      st.t = Math.min(len(), st.t + (prefersReducedMotion() ? 16 : 2));
      if (st.t >= len()) playing = false;
      draw();
    }
    if (playing) raf = requestAnimationFrame(tick);
  };

  const onTrace = (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[name="trace"]');
    if (!b) return;
    st.trace = b.value;
    st.t = Math.min(st.t, len());
    reconfigure();
  };
  const onSelect = () => {
    st.cfg = { size: Number(sel("size").value), ways: Number(sel("ways").value), block: Number(sel("block").value), policy: sel("policy").value as Policy, seed: 1 };
    reconfigure();
  };
  const onSlider = () => {
    stop();
    st.t = Number(slider.value);
    schedule();
  };
  const onPlay = () => {
    if (playing) {
      stop();
      draw();
      return;
    }
    if (st.t >= len()) st.t = 1;
    playing = true;
    raf = requestAnimationFrame(tick);
    draw();
  };
  const onStep = () => {
    stop();
    st.t = Math.min(len(), st.t + 1);
    schedule();
  };
  const onColumn = () => {
    stop();
    const per = 2 * trace(st.trace).n;
    st.t = Math.min(len(), (Math.floor(st.t / per) + 1) * per + 1);
    schedule();
  };

  const traces = figure.querySelector<HTMLElement>(".c3-traces")!;
  traces.addEventListener("click", onTrace);
  for (const n of ["size", "ways", "block", "policy"]) sel(n).addEventListener("change", onSelect);
  slider.addEventListener("input", onSlider);
  play.addEventListener("click", onPlay);
  button("step").addEventListener("click", onStep);
  button("column").addEventListener("click", onColumn);
  const unwatch = whenVisible(figure, (v) => {
    visible = v;
  });
  enableControls(figure);

  return () => {
    stop();
    cancel();
    unwatch();
    traces.removeEventListener("click", onTrace);
    for (const n of ["size", "ways", "block", "policy"]) sel(n).removeEventListener("change", onSelect);
    slider.removeEventListener("input", onSlider);
    play.removeEventListener("click", onPlay);
    button("step").removeEventListener("click", onStep);
    button("column").removeEventListener("click", onColumn);
  };
}
