// Browser side: every edit of the claim searches again.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { resultHtml, swap } from "./render.ts";

define("claim-search", (root) => {
  const claim = part<HTMLTextAreaElement>(root, "claim");
  const fit = () => {
    claim.style.height = "";
    if (claim.scrollHeight) claim.style.height = `${claim.scrollHeight + 2}px`;
  };
  const draw = eachFrame(() => {
    fit();
    const r = resultHtml(claim.value);
    for (const name of ["place", "rows", "note"] as const) part(root, name).innerHTML = r[name];
  });
  claim.addEventListener("input", draw);
  claim.addEventListener("keydown", (event) => {
    if (event.key === "Enter") event.preventDefault();
  });
  addEventListener("resize", fit);
  enable(root);
  draw();
  return {
    apply(edits) {
      claim.value = swap(edits);
      draw();
    },
  };
});
