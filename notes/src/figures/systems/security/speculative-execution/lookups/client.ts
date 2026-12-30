import { define, enable, part } from "#lib/figure.ts";
import type { Fix } from "./model.ts";
import { drawing, label, say } from "./render.ts";

define("spec-lookups", (root) => {
  const svg = part(root, "drawing");
  const linked = part<HTMLInputElement>(root, "linked");
  const fixes = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  // Two figures on a page must not share a radio group.
  for (const r of fixes) r.name = `${root.id || "lookups"}-fix`;
  const draw = () => {
    const fix = (fixes.find((r) => r.checked)?.value ?? "none") as Fix;
    svg.innerHTML = drawing(fix, linked.checked);
    svg.setAttribute("aria-label", label(fix, linked.checked));
    part(root, "say").innerHTML = say(fix, linked.checked);
  };
  root.addEventListener("change", draw);
  enable(root);
  return {
    /** "mask", "fence linked", "none": the fix, and whether the next table depends on the last entry. */
    apply(state) {
      const [fix, link] = state.split(" ");
      for (const r of fixes) r.checked = r.value === fix;
      linked.checked = link === "linked";
      draw();
    },
    target: () => svg,
  };
});
