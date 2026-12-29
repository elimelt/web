// Browser side: switches between coding the letters and coding guess counts.
// The reader's own counts arrive from the guessing game further up.

import { define, part } from "#lib/figure.ts";
import { ENOUGH } from "../GuessingGame/model.ts";
import { huffman } from "./model.ts";
import { LETTERS, PROGRAM, rowsHtml, totalHtml, type Mode } from "./render.ts";

define("guess-codes", (root) => {
  let yours: number[] = [];
  let mode: Mode = "letters";
  const radios = [...root.querySelectorAll<HTMLInputElement>("input")];
  const own = part(root, "yours");

  const draw = () => {
    const code = huffman<string | number>(mode === "letters" ? LETTERS : mode === "program" ? PROGRAM : yours);
    for (const r of radios) r.checked = r.value === mode;
    part(root, "rows").innerHTML = rowsHtml(code);
    part(root, "total").innerHTML = totalHtml(mode, code);
  };
  root.addEventListener("change", (event) => {
    mode = (event.target as HTMLInputElement).value as Mode;
    draw();
  });
  document.addEventListener("guess-counts", (event) => {
    yours = (event as CustomEvent<number[]>).detail;
    const enough = yours.length >= ENOUGH;
    own.querySelector("input")!.disabled = !enough;
    own.querySelector("small")!.hidden = enough;
    if (mode !== "you") return;
    if (!enough) mode = "letters";
    draw();
  });
  return {
    apply(state) {
      mode = state as Mode;
      draw();
    },
  };
});
