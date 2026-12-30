// Browser side: tap one expert and then another, and they change places. The
// tiles stay the same elements, so they can be seen to grow, shrink and move.

import { define, enable, part } from "#lib/figure.ts";
import { balance, gpuOf, inOrder, loads, score, time, trade, type Batch, type Seats, type Size } from "./model.ts";
import { NAMED, floor, px, scoreHtml, shareText, slowest, tileLabel, top } from "./render.ts";

const HINT: Record<Size, string> = {
  prompts: "Tap an expert, then the one it should change places with.",
  answers: "So few tokens that every expert takes the 13 microseconds its weights need.",
};

define("expert-seats", (root) => {
  let batch: Batch = "posts";
  let size: Size = "prompts";
  let seats: Seats = inOrder(batch);
  let picked: number | null = null;
  /** The one tile that Tab reaches; arrow keys move on from it. */
  let at = seats[0][0];

  const ground = part(root, "floor");
  const gpus = [...root.querySelectorAll<HTMLElement>("[data-gpu]")];
  const tiles = new Map([...root.querySelectorAll<HTMLElement>("[data-expert]")].map((t) => [Number(t.dataset.expert), t]));
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  const draw = (moved: number[] = []) => {
    const from = moved.map((e) => tiles.get(e)!.getBoundingClientRect());
    const load = loads(seats, batch, size);
    const { mean } = score(seats, batch, size);
    const most = Math.max(...load);
    const last = slowest(load);
    ground.style.height = floor(most);
    part(root, "mean").style.bottom = px(mean);
    seats.forEach((experts, g) => {
      const gpu = gpus[g];
      const stack = gpu.querySelector<HTMLElement>(".es-stack")!;
      experts.forEach((e, i) => {
        const tile = tiles.get(e)!;
        if (stack.children[i] !== tile) stack.insertBefore(tile, stack.children[i] ?? null);
        const t = time(e, batch, size);
        tile.style.height = px(t);
        tile.classList.toggle("es-small", t < NAMED);
        tile.classList.toggle("es-picked", e === picked);
        tile.setAttribute("aria-label", tileLabel(e, g, batch));
        tile.setAttribute("aria-pressed", String(e === picked));
        tile.tabIndex = e === at ? 0 : -1;
      });
      gpu.classList.toggle("es-most", g === last);
      gpu.querySelector<HTMLElement>(".es-wait")!.style.height = px(most - load[g]);
      gpu.querySelector(".es-top")!.textContent = top(load[g] / mean);
    });
    part(root, "score").innerHTML = scoreHtml(seats, batch, size);
    part(root, "hint").textContent = picked === null ? HINT[size] : `Expert ${picked} has ${shareText(picked, batch)}. Which one should it change places with? Tap a hatched area for the smallest expert under it.`;
    for (const r of radios) r.checked = r.value === batch || r.value === size;
    if (calm()) return;
    moved.forEach((e, i) => {
      const tile = tiles.get(e)!;
      const to = tile.getBoundingClientRect();
      tile.animate?.([{ transform: `translate(${from[i].left - to.left}px, ${from[i].top - to.top}px)`, zIndex: 2 }, { transform: "none", zIndex: 2 }], { duration: 320, easing: "ease-out" });
    });
  };

  const choose = (e: number) => {
    at = e;
    if (picked === null) picked = e;
    else if (picked === e) picked = null;
    else if (gpuOf(seats, picked) === gpuOf(seats, e)) picked = e;
    else {
      const pair = [picked, e];
      seats = trade(seats, picked, e, batch);
      picked = null;
      return draw(pair);
    }
    draw();
  };

  /** The tile that was tapped. Above a stack it is the top one, the smallest, which can be too thin to hit. */
  const under = (event: Event): number | null => {
    const el = event.target as Element;
    const tile = el.closest<HTMLElement>("[data-expert]");
    if (tile) return Number(tile.dataset.expert);
    const gpu = el.closest<HTMLElement>("[data-gpu]");
    return gpu ? seats[Number(gpu.dataset.gpu)].at(-1)! : null;
  };

  const step = (key: string): number | null => {
    const g = gpuOf(seats, at);
    const i = seats[g].indexOf(at);
    if (key === "ArrowUp") return seats[g][Math.min(i + 1, seats[g].length - 1)];
    if (key === "ArrowDown") return seats[g][Math.max(i - 1, 0)];
    if (key === "ArrowLeft" || key === "ArrowRight") return seats[(g + (key === "ArrowLeft" ? seats.length - 1 : 1)) % seats.length][i];
    return null;
  };

  enable(root);
  for (const tile of tiles.values()) tile.setAttribute("role", "button");
  for (const r of radios) {
    // Two copies of the figure on a page must not share one choice.
    const ofSize = r.name === "es-size";
    r.name = `${root.id}-${ofSize ? "size" : "batch"}`;
    r.addEventListener("change", () => {
      if (ofSize) size = r.value as Size;
      else batch = r.value as Batch;
      draw();
    });
  }
  ground.addEventListener("click", (event) => {
    const e = under(event);
    if (e !== null) choose(e);
  });
  ground.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && picked !== null) {
      picked = null;
      return draw();
    }
    const enter = event.key === "Enter" || event.key === " ";
    const next = enter ? null : step(event.key);
    if (!enter && next === null) return;
    event.preventDefault();
    if (enter) choose(at);
    else {
      at = next!;
      draw();
    }
    tiles.get(at)!.focus();
  });
  const seatAll = (how: () => Seats) => () => {
    seats = how();
    picked = null;
    draw();
  };
  part(root, "balance").addEventListener("click", seatAll(() => balance(batch)));
  part(root, "order").addEventListener("click", seatAll(() => inOrder(batch)));
  root.classList.add("es-live");
  draw();

  return {
    /** "posts on shakespeare": seats balanced for the first, showing the second, in the large batch.
     *  "original on ..." works too, and "..., answers" shows the small batch. */
    apply(state) {
      const [what, small] = state.split(", ");
      const [who, on] = what.split(" on ");
      batch = on as Batch;
      size = small ? "answers" : "prompts";
      seats = who === "original" ? inOrder("posts") : balance(who as Batch);
      picked = null;
      draw();
    },
  };
});
