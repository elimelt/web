// Browser side: pick a page, or fill one yourself.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { bytes, keptHtml, pageHtml, pageOf } from "./render.ts";
import { store } from "./model.ts";

define("page-press", (root) => {
  const text = part<HTMLTextAreaElement>(root, "text");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="kind"]')];
  const kind = () => radios.find((r) => r.checked)!.value;
  const draw = () => {
    const own = kind() === "yours";
    const page = own ? pageOf(text.value) : bytes(kind());
    const packed = store(page);
    part(root, "own").hidden = !own;
    part(root, "page").innerHTML = pageHtml(page, packed);
    part(root, "kept").innerHTML = keptHtml(packed);
  };
  enable(root);
  for (const r of radios) r.addEventListener("change", draw);
  text.addEventListener("input", eachFrame(draw));
  return {
    /** The name of a page; "base64" puts the source text in the box, encoded. */
    apply(state) {
      if (state === "base64") {
        text.value = btoa(String.fromCharCode(...bytes("source").subarray(0, 3072)));
        state = "yours";
      }
      for (const r of radios) r.checked = r.value === state;
      draw();
    },
    target: () => part(root, "page"),
  };
});
