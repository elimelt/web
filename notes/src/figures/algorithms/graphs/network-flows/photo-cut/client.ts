// Browser side: strokes on the photo and the price slider; the cut is computed
// again at most once a frame.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { BRUSH, HAIR, paint, paintLine, presetSeeds, segment } from "./model.ts";
import { IMG, countHtml, layers, type Brush } from "./render.ts";

define("photo-cut", (root) => {
  const photo = root.querySelector<SVGSVGElement>("[data-part=photo]")!;
  const price = part<HTMLInputElement>(root, "price");
  const undo = part<HTMLButtonElement>(root, "undo");
  const { w, h } = IMG;
  let seeds = presetSeeds(w, h);
  /** The strokes before each change; `own` says whether the reader had painted any of them. */
  let past: { seeds: typeof seeds; own: boolean }[] = [];
  let own = false;
  /** A phrase in the text has just taken the reader's strokes off. */
  const wiped = () => !own && !!past.at(-1)?.own;
  let cursor: [number, number] | null = null;
  let last: [number, number] | null = null;

  const draw = eachFrame(() => {
    const s = segment(IMG, seeds, Number(price.value));
    root.querySelector("[data-part=layers]")!.innerHTML = layers(seeds, s, cursor);
    part(root, "count").innerHTML = countHtml(s);
    part(root, "shown").textContent = price.value;
    undo.disabled = !past.length;
    undo.textContent = wiped() ? "Bring my strokes back" : "Undo stroke";
  });
  const keep = () => {
    past = [...past.slice(-49), { seeds: seeds.slice(), own }];
  };
  const stroke = () => {
    keep();
    own = true;
  };
  const brush = () => Number(root.querySelector<HTMLInputElement>("[name=brush]:checked")!.value) as Brush;
  const clamp = (x: number, top: number) => Math.max(0, Math.min(top - 1, Math.floor(x)));
  const pixel = (event: PointerEvent): [number, number] => {
    const r = photo.getBoundingClientRect();
    return [clamp(((event.clientX - r.left) / r.width) * w, w), clamp(((event.clientY - r.top) / r.height) * h, h)];
  };

  enable(root);
  photo.setAttribute("tabindex", "0");
  photo.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    photo.setPointerCapture(event.pointerId);
    last = pixel(event);
    cursor = null;
    stroke();
    paint(seeds, w, h, ...last, BRUSH, brush());
    draw();
  });
  photo.addEventListener("pointermove", (event) => {
    if (!last) return;
    const to = pixel(event);
    paintLine(seeds, w, h, last, to, BRUSH, brush());
    last = to;
    draw();
  });
  for (const type of ["pointerup", "pointercancel"] as const) photo.addEventListener(type, () => (last = null));
  photo.addEventListener("keydown", (event) => {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!move && event.key !== " ") return;
    event.preventDefault();
    cursor ??= [w / 2, h / 2];
    if (move) cursor = [clamp(cursor[0] + move[0], w), clamp(cursor[1] + move[1], h)];
    else {
      stroke();
      paint(seeds, w, h, ...cursor, BRUSH, brush());
    }
    draw();
  });
  photo.addEventListener("focus", () => {
    if (!photo.matches(":focus-visible")) return;
    cursor ??= [w / 2, h / 2];
    draw();
  });
  photo.addEventListener("blur", () => {
    cursor = null;
    draw();
  });
  price.addEventListener("input", draw);
  undo.addEventListener("click", () => {
    const before = past.pop();
    if (!before) return;
    ({ seeds, own } = before);
    draw();
  });
  draw();
  return {
    /** A price, with the strokes the page opened with. "8 hair" adds a stroke on the hair they miss. */
    apply(state) {
      const [value, extra] = state.split(" ");
      // The numbers in the text hold for the first strokes only; the reader's own can be brought back.
      if (own) keep();
      else if (!wiped()) past = [];
      own = false;
      seeds = presetSeeds(w, h);
      if (extra) paintLine(seeds, w, h, ...HAIR, BRUSH, 1);
      price.value = value;
      draw();
    },
  };
});
