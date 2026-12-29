// Browser side: a typed number, or a count of digits, runs again from the start.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { START, psi, run } from "./model.ts";
import { MOST, digitsText, plotHtml, verdictHtml } from "./render.ts";

define("exact-run", (root) => {
  const number = part<HTMLInputElement>(root, "number");
  const digits = part<HTMLInputElement>(root, "digits");
  const pieces = part<HTMLInputElement>(root, "pieces");

  const draw = eachFrame(() => {
    root.classList.toggle("xr-pieces", pieces.checked);
    const r = run(number.value);
    root.classList.toggle("xr-stale", !r);
    number.setAttribute("aria-invalid", String(!r));
    if (!r) {
      part(root, "verdict").textContent = "That isn\u2019t a decimal. Try \u22120.618.";
      return;
    }
    digits.value = String(Math.min(MOST, r.digits));
    part(root, "count").textContent = digitsText(r.digits);
    part(root, "plot").innerHTML = plotHtml(r);
    part(root, "verdict").innerHTML = verdictHtml(r);
  });

  enable(root);
  number.addEventListener("input", draw);
  digits.addEventListener("input", () => {
    number.value = psi(Number(digits.value));
    draw();
  });
  pieces.addEventListener("change", draw);
  draw();
  return {
    /** "pieces": the opening number with its two pieces. A number: that many digits. */
    apply(state) {
      number.value = state === "pieces" ? START : psi(Number(state));
      if (state === "pieces") {
        pieces.checked = true;
        part(root, "show").hidden = false;
      }
      draw();
    },
  };
});
