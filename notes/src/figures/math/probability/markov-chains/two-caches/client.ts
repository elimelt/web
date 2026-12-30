// Browser side: the reader's requests, or random ones, go to both caches.

import { define, enable, part } from "#lib/figure.ts";
import { START, begin, chances, opening, pick, request, some, uniform, type Pair, type Setup } from "./model.ts";
import { view } from "./render.ts";

define("pb-two-caches", (root) => {
  const room = part<HTMLInputElement>(root, "room");
  const skewed = part<HTMLInputElement>(root, "skewed");
  const next = uniform(312);
  let pair: Pair = opening();
  let timer = 0;

  const setup = (): Setup => ({ room: Number(room.value), skewed: skewed.checked });
  const draw = () => {
    const v = view(setup(), pair);
    for (const name of ["first", "signs", "second", "story", "read"] as const) part(root, name).innerHTML = v[name];
    part(root, "apart").setAttribute("d", v.apart);
    part(root, "distance").setAttribute("d", v.distance);
    part(root, "now").style.left = v.now;
    part(root, "roomSay").textContent = room.value;
    v.chances.forEach((c, i) => (part(root, `chance${i}`).textContent = c));
  };
  const stop = () => {
    clearInterval(timer);
    timer = 0;
  };
  const ask = (key: number) => {
    pair = request(pair, key, setup().room);
    draw();
  };
  const random = () => ask(pick(chances(skewed.checked), next()));
  const again = () => {
    stop();
    pair = begin(setup().room);
    draw();
  };
  const goOn = () => {
    stop();
    if (pair.met) pair = begin(setup().room);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      while (!pair.met) pair = request(pair, pick(chances(skewed.checked), next()), setup().room);
      draw();
      return;
    }
    random();
    timer = window.setInterval(() => (pair.met || !root.isConnected ? stop() : random()), 220);
  };

  enable(root);
  root.querySelectorAll<HTMLButtonElement>("[data-key]").forEach((b) => b.addEventListener("click", () => (stop(), ask(Number(b.dataset.key)))));
  part(root, "one").addEventListener("click", () => (stop(), random()));
  part(root, "all").addEventListener("click", goOn);
  part(root, "again").addEventListener("click", again);
  room.addEventListener("input", again);
  skewed.addEventListener("input", again);
  // A reload can bring back controls that aren't the drawn ones.
  room.value = `${START.room}`;
  skewed.checked = START.skewed;
  draw();
  return {
    /** "4", "7 skewed random 19", or "4 asks CFCF": room, popularity, and requests by chance or by hand. */
    apply(state) {
      stop();
      const words = state.split(" ");
      room.value = words[0];
      skewed.checked = words.includes("skewed");
      pair = begin(setup().room);
      if (words.includes("random")) pair = some(setup(), Number(words[words.indexOf("random") + 1]));
      const asks = words.includes("asks") ? words[words.indexOf("asks") + 1] : "";
      for (const letter of asks) pair = request(pair, letter.charCodeAt(0) - 65, setup().room);
      draw();
    },
  };
});
