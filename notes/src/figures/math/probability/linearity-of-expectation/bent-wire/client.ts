// Browser side: the slider bends the wire evenly, a finger or the mouse pulls it
// into any shape, and the button throws it again.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { bent, centered, pull, random, reuleaux, tally, throwsFrom, type Point, type Wire } from "./model.ts";
import { BENCH, SEED, START, above, averages, columns, onBench, onFloor, percent, rest, said, sum, turned } from "./render.ts";

define("pb-bent-wire", (root) => {
  const slider = part<HTMLInputElement>(root, "turns");
  const bench = part<SVGSVGElement & HTMLElement>(root, "bench");
  const grip = part(root, "grip");
  const bars = part(root, "bars");
  const straight = bars.getAttribute("aria-label")!.split("Straight wire")[1];
  let wire: Wire = bent(START);
  let shape = turned(START);
  let even = true;
  let next = random(SEED);
  let throws = throwsFrom(next, 6);

  const draw = () => {
    const b = onBench(wire);
    part(root, "first").setAttribute("d", b.first);
    part(root, "second").setAttribute("d", b.second);
    grip.setAttribute("d", b.whole);
    const t = tally(wire);
    const shares = columns(t);
    shares.forEach((s, c) => {
      part(root, `bar${c}`).style.height = `${(s * 100).toFixed(1)}%`;
      const label = part(root, `says${c}`);
      label.textContent = percent(s);
      label.style.bottom = `${above(s, c)}%`;
    });
    bars.setAttribute("aria-label", `Your wire: ${said(shares)}. Straight wire${straight}`);
    part(root, "averages").innerHTML = averages(t);
    part(root, "rest").textContent = rest(t);
    part(root, "turned").textContent = shape;
    // The slider has no position for a shape that isn't bent evenly.
    slider.toggleAttribute("data-off", !even);
    slider.setAttribute("aria-valuetext", shape);
    throws.forEach((thrown, k) => {
      const d = onFloor(wire, thrown), tile = part(root, `tile${k}`);
      tile.querySelector(".bw-first")!.setAttribute("d", d.first);
      tile.querySelector(".bw-second")!.setAttribute("d", d.second);
      tile.querySelector(".bw-dots")!.innerHTML = d.dots;
      tile.querySelector("figcaption")!.innerHTML = sum(d.count);
    });
  };
  const soon = eachFrame(draw);
  const bend = (turns: number) => {
    wire = bent(turns);
    shape = turned(turns);
    even = true;
    slider.value = `${turns}`;
    soon();
  };

  let held = -1;
  const place = (e: PointerEvent): Point => {
    const box = bench.getBoundingClientRect();
    const scale = BENCH.width / box.width;
    const inside = (v: number, most: number) => Math.min(most - 8, Math.max(8, v));
    return [(inside((e.clientX - box.left) * scale, BENCH.width) - BENCH.width / 2) / BENCH.board, (inside((e.clientY - box.top) * scale, BENCH.height) - BENCH.height / 2) / BENCH.board];
  };
  grip.addEventListener("pointerdown", (e) => {
    const [x, y] = place(e);
    const far = wire.map((p) => Math.hypot(p[0] - x, p[1] - y));
    held = far.indexOf(Math.min(...far));
    grip.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  grip.addEventListener("pointermove", (e) => {
    if (held < 0) return;
    wire = pull(wire, held, place(e));
    shape = "by hand";
    even = false;
    soon();
  });
  for (const end of ["pointerup", "pointercancel"]) grip.addEventListener(end, () => (held = -1));

  slider.addEventListener("input", () => bend(Number(slider.value)));
  part(root, "again").addEventListener("click", () => {
    throws = throwsFrom(next, 6);
    soon();
  });
  enable(root);
  // A reload can bring back a slider position that isn't the drawn one.
  bend(START);
  return {
    /** A number of turns, or "reuleaux". */
    apply(state) {
      if (state === "reuleaux") {
        wire = centered(reuleaux());
        shape = "three arcs";
        even = false;
        soon();
      } else bend(Number(state));
    },
  };
});
