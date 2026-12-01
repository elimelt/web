// Browser side of the systolic-array figure: pick a shape, then step, scrub
// or play through the cycles.

import { enableControls, lookup } from "../../shared/dom";
import { totalCycles } from "./model";
import { body, controls, DEFAULT, makeView, type View } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.sw");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let v: View = makeView(DEFAULT);
  let timer = 0;

  const stop = () => {
    if (timer) clearInterval(timer);
    timer = 0;
  };

  const drawControls = () => {
    part("controls").innerHTML = controls(v.s, v.t);
    enableControls(figure);
  };

  const draw = () => {
    const T = totalCycles(v.s);
    part("body").innerHTML = body(v);
    const { input, output, button } = lookup(figure);
    input("t").value = String(v.t);
    output("t-out").textContent = String(v.t);
    button("back").disabled = v.t === 0;
    button("step").disabled = v.t === T;
    button("play").textContent = timer ? "Pause" : v.t === T ? "Replay" : "Play";
  };

  const setT = (t: number) => {
    v = { ...v, t: Math.max(0, Math.min(totalCycles(v.s), t)) };
    if (v.t === totalCycles(v.s)) stop();
    draw();
  };

  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement | HTMLSelectElement;
    if (el.name === "t") {
      stop();
      setT(Number(el.value));
    } else if (el.name === "m" || el.name === "n" || el.name === "k") {
      stop();
      const s = { ...v.s, [el.name.toUpperCase()]: Number(el.value) };
      v = makeView(s);
      drawControls();
      draw();
      figure.querySelector<HTMLSelectElement>(`select[name="${el.name}"]`)?.focus();
    }
  };

  const onClick = (event: Event) => {
    const name = (event.target as Element).closest("button")?.getAttribute("name");
    if (name === "back") {
      stop();
      setT(v.t - 1);
    } else if (name === "step") {
      stop();
      setT(v.t + 1);
    } else if (name === "play") {
      if (timer) {
        stop();
        draw();
        return;
      }
      if (v.t === totalCycles(v.s)) v = { ...v, t: 0 };
      timer = window.setInterval(() => setT(v.t + 1), 800);
      draw();
    }
  };

  figure.addEventListener("input", onInput);
  figure.addEventListener("change", onInput);
  figure.addEventListener("click", onClick);
  drawControls();
  draw();
  return () => {
    stop();
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("change", onInput);
    figure.removeEventListener("click", onClick);
  };
}
