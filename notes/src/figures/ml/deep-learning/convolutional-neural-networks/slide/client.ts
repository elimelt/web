// Browser side: drag the digit or use the arrow keys, pick another, or draw one.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { asMnist, DIGITS, ink, move, room, run, type Point } from "./model.ts";
import { parts, place, START } from "./render.ts";
import { picture } from "../pixels.ts";

define("cnn-slide", (root) => {
  const pad = part(root, "pad");
  const pen = part<HTMLButtonElement>(root, "draw");
  const answer = part<HTMLOutputElement>(root, "answer");
  const where = part<HTMLOutputElement>(root, "place");
  const digits = [...root.querySelectorAll<HTMLButtonElement>('button[name="digit"]')];
  let image = DIGITS[START].image;
  let [dy, dx] = [0, 0];
  let strokes: Point[][] | null = null; // not null while the reader draws

  const draw = eachFrame(() => {
    const pass = run(move(image, dy, dx));
    const html = parts(pass);
    for (const name of ["first", "pooled", "second", "scores"] as const) part(root, name).innerHTML = html[name];
    part(root, "image").innerHTML = strokes ? picture(ink(strokes), 28, 1, 'class="cs-ink" aria-hidden="true"') : html.image;
    const blank = strokes !== null && !strokes.length;
    const said = blank ? "–" : String(pass.answer);
    if (answer.value !== said) answer.value = said;
    root.toggleAttribute("data-blank", blank);
    where.value = strokes ? "Draw one digit, large" : place(dy, dx);
  });

  const go = (y: number, x: number) => {
    const [up, down, left, right] = room(image);
    dy = Math.max(-up, Math.min(down, y));
    dx = Math.max(-left, Math.min(right, x));
    root.toggleAttribute("data-moved", root.hasAttribute("data-moved") || dy !== 0 || dx !== 0);
    draw();
  };
  const use = (next: Float32Array, label: number) => {
    image = next;
    digits.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.value) === label)));
    go(0, 0);
  };
  const drawing = (on: boolean) => {
    if (!on && strokes) strokes.length ? use(asMnist(strokes), -1) : use(DIGITS[START].image, START);
    strokes = on ? [] : null;
    if (on) image = new Float32Array(784);
    pen.setAttribute("aria-pressed", String(on));
    pen.textContent = on ? "Done" : "Draw your own";
    root.toggleAttribute("data-drawing", on);
    if (on) use(image, -1);
    draw();
  };

  const at = (e: PointerEvent): Point => {
    const r = pad.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 28, ((e.clientY - r.top) / r.height) * 28];
  };
  let from: { p: Point; dy: number; dx: number } | null = null;
  pad.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    pad.setPointerCapture(e.pointerId);
    const p = at(e);
    from = { p, dy, dx };
    if (!strokes) return;
    strokes.push([p]);
    image = asMnist(strokes);
    draw();
  });
  pad.addEventListener("pointermove", (e) => {
    if (!from) return;
    const p = at(e);
    if (strokes) {
      strokes.at(-1)!.push(p);
      image = asMnist(strokes);
      draw();
    } else go(from.dy + Math.round(p[1] - from.p[1]), from.dx + Math.round(p[0] - from.p[0]));
  });
  for (const end of ["pointerup", "pointercancel"]) pad.addEventListener(end, () => (from = null));
  pad.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!step || strokes) return;
    e.preventDefault();
    go(dy + step[0], dx + step[1]);
  });
  root.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (b === pen) drawing(!strokes);
    else if (b?.name === "digit") {
      if (strokes) {
        strokes = null;
        drawing(false);
      }
      use(DIGITS[Number(b.value)].image, Number(b.value));
    }
  });

  pad.tabIndex = 0;
  root.setAttribute("data-live", "");
  enable(root);
  return {
    /** "9 0,2": a digit, then how far down and right it is moved. */
    apply(state) {
      const [label, moved = "0,0"] = state.split(" ");
      if (strokes) {
        strokes = null;
        drawing(false);
      }
      use(DIGITS[Number(label)].image, Number(label));
      const [y, x] = moved.split(",").map(Number);
      go(y, x);
    },
  };
});
