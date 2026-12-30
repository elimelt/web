// Browser side: the reader names a block, and the page reads it.

import { define, enable, part } from "#lib/figure.ts";
import { OPENING, blockHtml, remarkHtml, stepsHtml, trailHtml, trailLabel } from "./render.ts";

define("disk-walk", (root) => {
  const input = part<HTMLInputElement>(root, "n");
  const again = part<HTMLButtonElement>(root, "again");
  const trail = part(root, "trail");
  let reads = [...OPENING];

  const draw = () => {
    part(root, "steps").innerHTML = stepsHtml(reads);
    part(root, "view").innerHTML = blockHtml(reads.at(-1)!);
    part(root, "remark").innerHTML = remarkHtml(reads);
    trail.innerHTML = trailHtml(reads);
    trail.setAttribute("aria-label", trailLabel(reads));
    again.hidden = reads.length < 2;
  };
  part<HTMLFormElement>(root, "form").addEventListener("submit", (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!/^\d+$/.test(text)) {
      part(root, "remark").textContent = "Type a block number, such as 1.";
    } else {
      reads = [...reads, Number(text)];
      draw();
    }
    input.value = "";
  });
  again.addEventListener("click", () => {
    reads = [0];
    draw();
    input.focus();
  });
  enable(root);
  return {
    apply: (state) => {
      reads = state.split(" ").map(Number);
      draw();
    },
  };
});
