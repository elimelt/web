// Browser side: the arguments of the launch, the thread, and pointing at an
// element to pick the thread that takes it.

import { define, enable, part } from "#lib/figure.ts";
import { LANES, N, SIZES, WARPS, threadOf, type Launch } from "./model.ts";
import { DEFAULT, THREAD, blockHtml, keyHtml, loadsHtml, rowsHtml, say } from "./render.ts";

define("triton-block-split", (root) => {
  const n = part<HTMLSelectElement>(root, "n");
  const size = part<HTMLSelectElement>(root, "size");
  const warps = part<HTMLSelectElement>(root, "warps");
  const thread = part<HTMLInputElement>(root, "thread");
  const strip = part(root, "strip");
  let launch: Launch = { ...DEFAULT };
  let chosen = THREAD;

  const draw = () => {
    part(root, "say").innerHTML = say(launch, chosen);
    part(root, "loads").innerHTML = loadsHtml(launch, chosen);
    part(root, "key").innerHTML = keyHtml(launch, chosen);
    part(root, "rows").innerHTML = rowsHtml(launch);
    strip.innerHTML = blockHtml(launch, chosen);
  };
  const set = (next: Launch, t: number) => {
    launch = next;
    const last = LANES * next.warps - 1;
    chosen = Math.max(0, Math.min(last, t));
    n.value = String(next.even ? N.even : N.odd);
    size.value = String(next.size);
    warps.value = String(next.warps);
    thread.max = String(last);
    if (Number(thread.value) !== chosen || thread.value === "") thread.value = String(chosen);
    draw();
  };
  const read = () => set({ size: Number(size.value), warps: Number(warps.value), even: Number(n.value) === N.even }, chosen);

  enable(root);
  for (const s of [n, size, warps]) {
    s.disabled = false;
    s.addEventListener("change", read);
  }
  // While the box is empty or half typed, the last thread stays drawn.
  thread.addEventListener("input", () => {
    const t = thread.valueAsNumber;
    if (Number.isInteger(t) && t >= 0 && t < LANES * launch.warps) {
      chosen = t;
      draw();
    }
  });
  thread.addEventListener("change", () => set(launch, Number.isNaN(thread.valueAsNumber) ? chosen : Math.trunc(thread.valueAsNumber)));

  const point = (event: PointerEvent) => {
    const r = strip.getBoundingClientRect();
    const col = Math.floor(((event.clientX - r.left) / r.width) * 128);
    const row = Math.floor(((event.clientY - r.top) / r.height) * (launch.size / 128));
    if (col < 0 || col > 127 || row < 0 || row >= launch.size / 128) return;
    const t = threadOf(launch, row * 128 + col);
    if (t !== chosen) set(launch, t);
  };
  strip.addEventListener("pointermove", point);
  strip.addEventListener("pointerdown", point);

  return {
    target: () => root.querySelector(".tb-shown"),
    /** "1024 4 odd 5": block size, warps, whether n is a multiple of 16, thread. */
    apply(state) {
      const [s, w, e, t] = state.split(" ");
      if (!SIZES.includes(+s) || !WARPS.includes(+w)) throw new Error(`triton-block-split: ${state}`);
      set({ size: +s, warps: +w, even: e === "even" }, +t);
    },
  };
});
