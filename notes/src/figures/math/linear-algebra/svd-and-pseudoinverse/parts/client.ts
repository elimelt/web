// Browser side: the slider and the phrases in the text set how many parts are kept.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { N } from "./model.ts";
import type { Picture } from "./model.ts";
import { address, grey, partsOf, state } from "./render.ts";

/** A canvas in place of the build-time image, so that dragging doesn't flicker. */
function painter(img: HTMLImageElement): (picture: Picture) => void {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = N;
  const pen = canvas.getContext?.("2d");
  if (!pen) return (picture) => { img.src = address(picture); };
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", img.alt);
  const pixels = pen.createImageData(N, N);
  return (picture) => {
    picture.forEach((x, i) => pixels.data.set([grey(x), grey(x), grey(x), 255], 4 * i));
    pen.putImageData(pixels, 0, 0);
    if (img.isConnected) img.replaceWith(canvas);
  };
}

define("svd-parts", (root) => {
  const slider = part<HTMLInputElement>(root, "keep");
  const scale = root.querySelector<HTMLElement>(".sp-scale")!;
  const kept = root.querySelector('[data-part="kept"]')!;
  const paint = { smeared: painter(part<HTMLImageElement>(root, "smeared")), undone: painter(part<HTMLImageElement>(root, "undone")) };
  const say = (name: string, text: string) => { part<HTMLOutputElement>(root, name).value = text; };
  const draw = eachFrame(() => {
    const k = Number(slider.value);
    const now = state(k);
    paint.smeared(now.smeared);
    paint.undone(now.undone);
    say("k", String(k));
    for (const name of ["k-smeared", "k-undone"]) say(name, partsOf(k));
    say("note-smeared", now.smearedNote);
    say("note-undone", now.undoneNote);
    say("sigma", now.sigma);
    say("inverse", now.inverse);
    slider.setAttribute("aria-valuetext", now.tone);
    kept.setAttribute("width", String(k));
    kept.setAttribute("viewBox", `-.5 0 ${k} 180`);
    scale.setAttribute("style", now.place);
    scale.dataset.zone = now.zone;
  });
  enable(root);
  slider.addEventListener("input", draw);
  return {
    apply(k) {
      slider.value = k;
      draw();
    },
    target: () => root.querySelector(".sp-pictures"),
  };
});
