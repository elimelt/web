// Browser side of the adder figure: switch network and width, draw new
// operands, and scrub or play the time t through the unit-delay simulation.

import { enableControls, frameScheduler, lookup, prefersReducedMotion, whenVisible } from "../../shared/dom";
import { mulberry32 } from "../../shared/random";
import { build, randomBits, SHOWN, WIDTHS, worstCase, type Arch } from "./model";
import { axisMax, body, initialState, SEED, tOut, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ap");
  if (!figure) return () => {};
  const { part, input, output, button } = lookup(figure);
  let st: State = initialState({ arch: figure.dataset.arch, width: figure.dataset.width });
  let rand = mulberry32(SEED + 1);
  let timer = 0;
  let visible = true;

  const stop = () => {
    if (timer) clearInterval(timer);
    timer = 0;
  };

  const draw = () => {
    const v = body(st);
    part("diagram").innerHTML = v.diagram;
    part("operands").innerHTML = v.operands;
    part("summary").innerHTML = v.summary;
    part("table").innerHTML = v.table;
    const slider = input("t");
    slider.max = String(axisMax(st.W));
    slider.value = String(st.t);
    output("t-out").value = tOut(st.t);
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[name=arch], button[name=width]")) {
      const current = b.name === "arch" ? st.arch : String(st.W);
      b.setAttribute("aria-pressed", String(b.value === current));
    }
    button("play").textContent = timer ? "Pause" : "Play";
  };
  const { schedule, cancel } = frameScheduler(draw);

  const end = () => build(st.arch, st.W).maxDepth;
  const tick = () => {
    if (!visible) return;
    if (st.t >= end()) {
      stop();
    } else st = { ...st, t: st.t + 1 };
    schedule();
  };
  const play = () => {
    if (timer) {
      stop();
      return schedule();
    }
    if (prefersReducedMotion()) {
      st = { ...st, t: end() };
      return schedule();
    }
    st = { ...st, t: 0 };
    timer = window.setInterval(tick, Math.max(40, Math.min(250, 2400 / end())));
    schedule();
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.name === "play") return play();
    stop();
    if (b.name === "arch" && SHOWN.includes(b.value as Arch)) st = { ...st, arch: b.value as Arch, t: axisMax(st.W) };
    else if (b.name === "width" && WIDTHS.includes(Number(b.value))) {
      const W = Number(b.value);
      st = { ...st, W, a: randomBits(W, rand), b: randomBits(W, rand), t: axisMax(W) };
    } else if (b.name === "random") st = { ...st, a: randomBits(st.W, rand), b: randomBits(st.W, rand), t: axisMax(st.W) };
    else if (b.name === "worst") {
      const [a, bb] = worstCase(st.W);
      st = { ...st, a, b: bb, t: axisMax(st.W) };
    } else return;
    schedule();
  };
  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement;
    if (el.name !== "t") return;
    stop();
    st = { ...st, t: Number(el.value) };
    schedule();
  };

  const unwatch = whenVisible(figure, (v) => {
    visible = v;
  });
  figure.addEventListener("click", onClick);
  figure.addEventListener("input", onInput);
  enableControls(figure);
  draw();
  return () => {
    stop();
    cancel();
    unwatch();
    rand = () => 0;
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("input", onInput);
  };
}
