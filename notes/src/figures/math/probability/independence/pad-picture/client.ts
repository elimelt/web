// Browser side: draw on the pictures, set the pad's chance, draw a new pad, use it twice.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { H, SHIP, W, WORDS, type Picture } from "./model.ts";
import { NAMES, START, counts, ink, pictures, type State } from "./render.ts";

define("pb-pad-picture", (root) => {
  const chance = part<HTMLInputElement>(root, "chance");
  const twice = part<HTMLInputElement>(root, "twice");
  const text = (name: string, value: string) => (part(root, name).textContent = value);
  const state: State = { ...START, first: SHIP.slice(), second: WORDS.slice() };

  const show = () => {
    state.chance = Number(chance.value);
    part(root, "again").hidden = !twice.checked;
    const all = pictures(state);
    for (const name of NAMES) part(root, name).setAttribute("d", ink(all[name]));
    const c = counts(state);
    text("ink", c.ink);
    text("paper", c.paper);
    text("chanceText", `${state.chance}%`);
  };
  const later = eachFrame(show);

  /** Pointer and arrow keys on one picture. */
  const drawOn = (which: "first" | "second") => {
    const svg = root.querySelector<SVGSVGElement>(`[data-pic="${which}"]`)!;
    const at = svg.querySelector<SVGRectElement>(".pp-at")!;
    let value: number | null = null;
    let [x, y] = [W / 2, H / 2];
    let last = [x, y];
    const place = (e: PointerEvent) => {
      const box = svg.getBoundingClientRect();
      const inside = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(v * n)));
      return [inside((e.clientX - box.left) / box.width, W), inside((e.clientY - box.top) / box.height, H)];
    };
    const set = (px: number, py: number, v: number) => {
      const picture: Picture = state[which];
      picture[py * W + px] = v;
    };
    // A stroke two pixels wide, filled in between two pointer events.
    const stroke = ([ax, ay]: number[], [bx, by]: number[]) => {
      const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1);
      for (let i = 0; i <= steps; i++) {
        const px = Math.round(ax + ((bx - ax) * i) / steps);
        const py = Math.round(ay + ((by - ay) * i) / steps);
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (px + dx < W && py + dy < H) set(px + dx, py + dy, value!);
      }
    };
    svg.tabIndex = 0;
    svg.setAttribute("role", "application");
    svg.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      svg.setPointerCapture?.(e.pointerId);
      last = place(e);
      value = state[which][last[1] * W + last[0]] ? 0 : 1;
      stroke(last, last);
      later();
    });
    svg.addEventListener("pointermove", (e) => {
      if (value === null) return;
      const now = place(e);
      stroke(last, now);
      last = now;
      later();
    });
    for (const end of ["pointerup", "pointercancel"]) svg.addEventListener(end, () => (value = null));
    svg.addEventListener("keydown", (e) => {
      const move: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (move[e.key]) {
        x = (x + move[e.key][0] + W) % W;
        y = (y + move[e.key][1] + H) % H;
        at.setAttribute("x", `${x}`);
        at.setAttribute("y", `${y}`);
      } else if (e.key === " ") {
        set(x, y, state[which][y * W + x] ? 0 : 1);
        later();
      } else return;
      e.preventDefault();
    });
  };

  enable(root);
  drawOn("first");
  drawOn("second");
  chance.addEventListener("input", later);
  twice.addEventListener("change", show);
  part(root, "fresh").addEventListener("click", () => {
    state.draw = Float64Array.from(crypto.getRandomValues(new Uint32Array(W * H)), (n) => n / 2 ** 32);
    show();
  });
  part(root, "clear").addEventListener("click", () => {
    state.first.fill(0);
    show();
  });
  // A reload can bring back a slider or box that isn't the drawn one.
  chance.value = `${START.chance}`;
  twice.checked = false;
  show();

  return {
    /** "once 45", "twice 50": how often the pad is used and its chance of a 1. Both pictures come back. */
    apply(to) {
      const [uses, value] = to.split(" ");
      twice.checked = uses === "twice";
      chance.value = value;
      state.first = SHIP.slice();
      state.second = WORDS.slice();
      show();
    },
    target: () => part(root, twice.checked ? "again" : "first"),
  };
});
