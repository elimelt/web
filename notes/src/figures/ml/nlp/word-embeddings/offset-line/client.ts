// Browser side: the three words are looked up again on every key.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { fetchBytes, whenNear } from "../fetch.ts";
import { type Embeddings, decode } from "./model.ts";
import { alone, answers, solve, status, sum } from "./render.ts";

define("offset-line", (root) => {
  let e: Embeddings | null = null;
  const boxes = [0, 1, 2].map((i) => part<HTMLInputElement>(root, `w${i}`));
  const draw = eachFrame(() => {
    if (!e) return;
    const words = boxes.map((b) => b.value);
    const l = solve(e, words);
    part(root, "status").innerHTML = status(l, e.n);
    if ("missing" in l) return;
    part(root, "barred-head").innerHTML = part(root, "free-head").innerHTML = sum(words);
    part(root, "alone-head").innerHTML = alone(words);
    for (const key of ["barred", "free", "alone"] as const) part(root, key).innerHTML = answers(e, l[key], words);
  });
  whenNear(root, () => {
    fetchBytes(root.dataset.src!).then((bytes) => {
      e = decode(bytes);
      enable(root);
      draw();
    }, () => {
      // Without the data the drawn figure stays, with its controls off.
    });
  });
  root.addEventListener("input", draw);
  return {
    apply(state) {
      state.split(" ").forEach((w, i) => {
        boxes[i].value = w;
      });
      draw();
    },
  };
});
