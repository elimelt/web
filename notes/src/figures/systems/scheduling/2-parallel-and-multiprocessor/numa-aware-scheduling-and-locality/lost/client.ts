// Browser side: the terms and the time the core stays busy are sliders, and
// the chart itself can be dragged.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SIZES, START, type State, X_MAX, parts } from "./render.ts";
import { FRAMES } from "./plot.ts";

define("numa-lost", (root) => {
  const s: State = { ...START };
  const input = (name: string) => part<HTMLInputElement>(root, name);
  const chart = part(root, "chart");
  const draw = eachFrame(() => {
    const p = parts(s);
    for (const name of ["chart", "strip", "busy", "rows", "sum"]) part(root, name).innerHTML = p[name];
    for (const name of ["f", "r", "gb", "speed"]) {
      part(root, `${name}-out`).innerHTML = p[name];
      input(name).setAttribute("aria-valuetext", part(root, `${name}-out`).textContent!);
    }
  });
  const show = () => {
    input("L").value = `${s.L}`;
    input("f").value = `${Math.round(s.f * 100)}`;
    input("r").value = `${s.r}`;
    input("gb").value = `${SIZES.indexOf(s.gb)}`;
    input("speed").value = `${s.speed}`;
    input("other").checked = !!s.other;
    draw();
  };
  root.addEventListener("input", () => {
    s.L = +input("L").value;
    s.f = +input("f").value / 100;
    s.r = +input("r").value;
    s.gb = SIZES[+input("gb").value];
    s.speed = +input("speed").value;
    s.other = input("other").checked;
    draw();
  });
  const pull = (event: PointerEvent) => {
    if (!(event.buttons & 1)) return;
    const box = chart.getBoundingClientRect();
    if (!box.width) return;
    const f = [...chart.querySelectorAll("svg")].findIndex((v) => v.getBoundingClientRect().width > 0) === 1 ? FRAMES.narrow : FRAMES.wide;
    const x = ((event.clientX - box.left) / box.width) * f.w;
    s.L = Math.round(Math.max(0, Math.min(1, (x - f.left) / (f.w - f.left - f.right))) * X_MAX);
    show();
  };
  chart.addEventListener("pointerdown", (event) => {
    chart.setPointerCapture(event.pointerId);
    pull(event);
  });
  chart.addEventListener("pointermove", pull);
  enable(root);
  show();
  return {
    /** "r=2.2 f=90 L=10 gb=16 speed=3.7 other=1", any of them. The rest go back to the start. */
    apply(state) {
      Object.assign(s, START);
      for (const [k, v] of state.split(" ").map((t) => t.split("="))) {
        if (k === "other") s.other = v === "1";
        else s[k as Exclude<keyof State, "other">] = k === "f" ? +v / 100 : +v;
      }
      show();
    },
  };
});
