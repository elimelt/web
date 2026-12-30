// Browser side: type a line and both tokenizers cut it at once.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { encode } from "./model.ts";
import { READERS, countHtml, tokensHtml } from "./render.ts";

define("bpe-two-readers", (root) => {
  const line = part<HTMLInputElement>(root, "line");
  const draw = () => {
    for (const { id, vocab } of READERS) {
      const tokens = encode(line.value, vocab);
      part(root, id).innerHTML = tokensHtml(tokens);
      part(root, `${id}-count`).innerHTML = countHtml(tokens.length);
    }
  };
  enable(root);
  draw();
  line.addEventListener("input", eachFrame(draw));
  return {
    apply(state) {
      line.value = state;
      draw();
    },
  };
});
