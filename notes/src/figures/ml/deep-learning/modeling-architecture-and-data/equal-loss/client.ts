// Browser side: two sliders, three goals, and the point itself, which can be dragged along the curve.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { VOLUMES, about, goal } from "./model.ts";
import { EDGE, SHAPES, START, type State, chart, least, reading, toSize, toStep, volume } from "./render.ts";

define("equal-loss", (root) => {
  const size = part<HTMLInputElement>(root, "n");
  const served = part<HTMLInputElement>(root, "served");
  const goals = [...root.querySelectorAll<HTMLInputElement>('input[name="of"]')];
  const box = part(root, "chart");
  const s: State = { ...START };

  const draw = eachFrame(() => {
    s.n = Math.max(s.n, least(s));
    box.innerHTML = Object.values(SHAPES).map((g) => chart(s, g)).join("");
    part(root, "reading").innerHTML = reading(s);
    size.value = String(toStep(s.n));
    size.setAttribute("aria-valuetext", about(s.n));
    served.value = String(VOLUMES.indexOf(s.served));
    served.setAttribute("aria-valuetext", volume(s.served));
    part<HTMLOutputElement>(root, "n-out").value = about(s.n);
    part<HTMLOutputElement>(root, "served-out").value = volume(s.served);
    for (const g of goals) g.checked = g.value === s.of;
  });
  const set = (change: Partial<State>) => {
    Object.assign(s, change);
    draw();
  };

  size.addEventListener("input", () => set({ n: toSize(Number(size.value)) }));
  served.addEventListener("input", () => set({ served: VOLUMES[Number(served.value)] }));
  for (const g of goals) g.addEventListener("change", () => set({ of: g.value, n: goal(g.value).n }));

  const follow = (event: PointerEvent) => {
    const svg = [...box.querySelectorAll("svg")].find((e) => e.getBoundingClientRect().width)!;
    const shape = svg.classList.contains("el-phone") ? SHAPES.phone : SHAPES.wide;
    const r = svg.getBoundingClientRect();
    const x = ((event.clientX - r.left) / r.width) * shape.w;
    const share = (x - shape.left) / (shape.w - shape.left - EDGE);
    set({ n: toSize(Math.min(1, Math.max(0, share)) * Number(size.max)) });
  };
  box.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    box.setPointerCapture(event.pointerId);
    follow(event);
  });
  box.addEventListener("pointermove", (event) => {
    if (box.hasPointerCapture(event.pointerId)) follow(event);
  });

  enable(root);
  root.querySelector("fieldset")!.disabled = false;
  return {
    /** "gopher", or any of "of=llama n=7e9 served=3e12"; what isn't named stays. */
    apply(state) {
      const m = Object.fromEntries(state.split(" ").map((w) => w.split("=")));
      set({ ...(m.of ? { of: m.of, n: goal(m.of).n } : {}), ...(m.n ? { n: Number(m.n) } : {}), ...(m.served ? { served: Number(m.served) } : {}) });
    },
    target: () => box,
  };
});
