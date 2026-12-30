// Browser side: both models run again for every passage and every length.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { decode, losses, type Model } from "./model.ts";
import passages from "./passages.json" with { type: "json" };
import { cells, readout } from "./render.ts";

const BASE = "/ml/deep-learning/decoder-only-transformers-experiments/letter-loss/";
const load = async (name: string): Promise<Model> => {
  const r = await fetch(`${BASE}${name}.bin`);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return decode(new Uint8Array(await r.arrayBuffer()));
};

define("letter-loss", (root) => {
  const read = part<HTMLInputElement>(root, "read");
  let models: Model[] | null = null;
  let which = 0;
  // With the mask, what follows a letter can't change its loss: one run serves every length.
  let masked: number[] = [];

  const draw = eachFrame(() => {
    if (!models) return;
    const text = passages[which];
    const n = Number(read.value);
    const view = { text, masked: masked.slice(0, n), open: losses(models[1], text.slice(0, n + 1), false) };
    part(root, "line").innerHTML = cells(view);
    part(root, "count").textContent = String(n);
    part(root, "sum").innerHTML = readout(view);
  });
  const start = () =>
    Promise.all([load("causal"), load("none")]).then(
      (m) => {
        models = m;
        masked = losses(m[0], passages[0], true);
        enable(root);
      },
      () => (part(root, "sum").textContent += " The models did not load, so the figure shows this passage only."),
    );
  new IntersectionObserver(
    (seen, watch) => {
      if (!seen.some((s) => s.isIntersecting)) return;
      watch.disconnect();
      start();
    },
    { rootMargin: "600px" },
  ).observe(root);

  read.addEventListener("input", draw);
  part(root, "other").addEventListener("click", () => {
    if (!models) return;
    which = (which + 1) % passages.length;
    masked = losses(models[0], passages[which], true);
    draw();
  });
  return {
    // The text speaks of the first passage, so a phrase in it restores that one.
    apply(state) {
      which = 0;
      read.value = state;
      if (models) masked = losses(models[0], passages[0], true);
      draw();
    },
  };
});
