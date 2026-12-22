// Browser side of the softmax regions figure. The page already holds the
// trained opening state; this enables the controls, and after every edit of
// the reviews, the L2 switch or the weights it restarts gradient descent from
// the current weights and runs it a few hundred steps per frame.

import { enableControls, frameScheduler, lookup, prefersReducedMotion, svgPoint, whenVisible } from "../../shared/dom";
import { advance, hasMinimizer, MAX, NOTE_W, OPENING, separable, shift, startRun, type Cls, type Weights } from "./model";
import { initialState, lambdaOf, plane, readout, simplex, trace, ux, uy, weights, type State } from "./render";

const STEPS_PER_FRAME = 300;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.softmax-regions");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const box = part("plane");
  const l2 = input("l2");
  let s: State = initialState();
  let visible = false;
  let frame = 0;

  const draw = () => {
    box.innerHTML = plane(s);
    part("simplex").innerHTML = simplex(s);
    part("trace").innerHTML = trace(s.run);
    part("readout").innerHTML = readout(s);
    part("weights").innerHTML = weights(s.run.W);
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="cls"]'))
      b.setAttribute("aria-pressed", String(Number(b.value) === s.cls));
  };
  const { schedule, cancel } = frameScheduler(draw);

  const tick = () => {
    frame = 0;
    if (s.run.done) return;
    s = { ...s, run: advance(s.run, s.pts, lambdaOf(s), STEPS_PER_FRAME) };
    draw();
    if (!s.run.done && visible) frame = requestAnimationFrame(tick);
  };
  const go = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (prefersReducedMotion()) {
      s = { ...s, run: advance(s.run, s.pts, lambdaOf(s), 100000) };
      schedule();
    } else if (visible) frame = requestAnimationFrame(tick);
    else schedule();
  };

  /** Restarts training from W after the reviews or the penalty changed. */
  const restart = (W: Weights, ptsChanged: boolean) => {
    const sep = ptsChanged ? separable(s.pts) : s.sep;
    const min = ptsChanged ? hasMinimizer(s.pts) : s.min;
    s = { ...s, sep, min, run: startRun(W, s.pts, lambdaOf(s)) };
    schedule();
    go();
  };

  const toggleAt = (x: number, y: number, remove: number | null) => {
    if (remove !== null) s = { ...s, pts: s.pts.filter((_, i) => i !== remove) };
    else s = { ...s, pts: [...s.pts, { x, y, c: s.cls }] };
    restart(s.run.W, true);
  };

  const onPlaneClick = (event: MouseEvent) => {
    const svg = box.querySelector<SVGSVGElement>("svg");
    if (!svg) return;
    const hit = (event.target as Element).closest("[data-i]");
    if (hit) {
      toggleAt(0, 0, Number(hit.getAttribute("data-i")));
      return;
    }
    const pt = svgPoint(svg, event);
    if (!pt) return;
    const x = Math.round(ux(pt.x));
    const y = Math.round(uy(pt.y));
    if (x < 0 || y < 0 || x > MAX || y > MAX) return;
    toggleAt(x, y, null);
  };

  const onKey = (event: KeyboardEvent) => {
    const cur = s.cursor ?? [2, 1];
    const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (moves[event.key]) {
      const [dx, dy] = moves[event.key];
      s = { ...s, cursor: [Math.min(MAX, Math.max(0, cur[0] + dx)), Math.min(MAX, Math.max(0, cur[1] + dy))] };
      schedule();
    } else if (event.key === "Enter" || event.key === " ") {
      toggleAt(cur[0], cur[1], null);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      let last = -1;
      s.pts.forEach((p, i) => {
        if (p.x === cur[0] && p.y === cur[1]) last = i;
      });
      if (last >= 0) toggleAt(0, 0, last);
    } else if (event.key === "1" || event.key === "2" || event.key === "3") {
      s = { ...s, cls: (Number(event.key) - 1) as Cls };
      schedule();
    } else return;
    event.preventDefault();
  };

  const onFocus = () => {
    if (!s.cursor) {
      s = { ...s, cursor: [2, 1] };
      schedule();
    }
  };
  const onBlur = () => {
    s = { ...s, cursor: null };
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.name === "cls") {
      s = { ...s, cls: Number(b.value) as Cls };
      schedule();
    } else if (b.name === "shift") {
      restart(shift(s.run.W, [1, 1, 1]), false);
    } else if (b.name === "reset") {
      s = { ...s, pts: OPENING.map((p) => ({ ...p })) };
      restart(NOTE_W.map((w) => [...w]), true);
    }
  };

  const onL2 = () => {
    s = { ...s, l2: l2.checked };
    restart(s.run.W, false);
  };

  const stopWatching = whenVisible(figure, (v) => {
    visible = v;
    if (v && !s.run.done && !frame) go();
  });

  box.addEventListener("click", onPlaneClick);
  box.addEventListener("keydown", onKey);
  box.addEventListener("focus", onFocus);
  box.addEventListener("blur", onBlur);
  figure.addEventListener("click", onClick);
  l2.addEventListener("change", onL2);
  enableControls(figure);
  figure.dataset.live = "true";
  draw();

  return () => {
    stopWatching();
    if (frame) cancelAnimationFrame(frame);
    cancel();
    box.removeEventListener("click", onPlaneClick);
    box.removeEventListener("keydown", onKey);
    box.removeEventListener("focus", onFocus);
    box.removeEventListener("blur", onBlur);
    figure.removeEventListener("click", onClick);
    l2.removeEventListener("change", onL2);
  };
}
