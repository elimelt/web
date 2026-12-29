// Browser side: draw on the operands, type them, or draw a random pair.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { hex, OUTPUTS, parseHex, race, random64, W, type Race } from "./model.ts";
import { barsPath, cells, END, most, readout, START, ticksPath } from "./render.ts";

define("carry-race", (root) => {
  const fields = { a: part<HTMLInputElement>(root, "a"), b: part<HTMLInputElement>(root, "b") };
  const path = (name: string) => root.querySelector(`[data-part="${name}"]`)!;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let now: Race = race(...START);
  // What is on the screen, on its way to `now`.
  let shown = [...now.ripple];

  const bars = eachFrame(() => {
    const far = now.ripple.some((t, i) => Math.abs(t - shown[i]) > 0.3);
    shown = far && !still.matches ? shown.map((s, i) => s + (now.ripple[i] - s) * 0.22) : [...now.ripple];
    path("bars").setAttribute("d", barsPath(shown));
    if (far) bars();
  });
  const show = (a: bigint, b: bigint, typed?: "a" | "b") => {
    now = race(a, b);
    for (const k of ["a", "b"] as const) {
      if (k !== typed) fields[k].value = hex(now[k]);
      fields[k].removeAttribute("aria-invalid");
      path(`${k}-bits`).setAttribute("d", cells(now[k]));
    }
    path("differ-bits").setAttribute("d", cells(a ^ b));
    path("ticks").setAttribute("d", ticksPath(now.ks));
    part(root, "now").innerHTML = readout(now);
    part(root, "this").style.top = `${(100 * most(now.ripple)) / END}%`;
    bars();
  };

  for (const k of ["a", "b"] as const) {
    fields[k].addEventListener("input", () => {
      const n = parseHex(fields[k].value);
      if (n === null) fields[k].setAttribute("aria-invalid", "true");
      else show(k === "a" ? n : now.a, k === "b" ? n : now.b, k);
    });
    fields[k].addEventListener("change", () => show(now.a, now.b));
  }
  part(root, "random").addEventListener("click", () => show(random64(), random64()));

  // A press flips one bit; moving on paints the same value over its neighbours.
  let paint: { row: "a" | "b"; value: boolean; last: number } | null = null;
  const put = (event: PointerEvent, svg: Element) => {
    const box = svg.getBoundingClientRect();
    const at = Math.floor(((event.clientX - box.left) / box.width) * OUTPUTS);
    const i = Math.max(0, Math.min(W - 1, OUTPUTS - 1 - at));
    if (!paint) {
      const name = (svg as SVGElement).dataset.row as "a" | "b";
      paint = { row: name, value: ((now[name] >> BigInt(i)) & 1n) === 0n, last: i };
    }
    let n = now[paint.row];
    for (let k = Math.min(i, paint.last); k <= Math.max(i, paint.last); k++) n = paint.value ? n | (1n << BigInt(k)) : n & ~(1n << BigInt(k));
    paint.last = i;
    show(paint.row === "a" ? n : now.a, paint.row === "b" ? n : now.b);
  };
  for (const svg of root.querySelectorAll<SVGSVGElement>(".cr-a, .cr-b")) {
    svg.addEventListener("pointerdown", (event) => {
      svg.setPointerCapture(event.pointerId);
      paint = null;
      put(event, svg);
    });
    svg.addEventListener("pointermove", (event) => {
      if (paint) put(event, svg);
    });
    for (const end of ["pointerup", "pointercancel"]) svg.addEventListener(end, () => (paint = null));
  }

  enable(root);
  return {
    // "ffffffffffffffff,0" sets both numbers.
    apply(state) {
      const [a, b] = state.split(",").map(parseHex);
      show(a ?? 0n, b ?? 0n);
    },
  };
});
