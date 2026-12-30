import { define, enable, part } from "#lib/figure.ts";
import { TRIES, type Version } from "./model.ts";
import { drawing, label, say, tries } from "./render.ts";

define("rb-answers", (root) => {
  const svg = part(root, "drawing");
  const slider = part<HTMLInputElement>(root, "tries");
  const versions = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  for (const r of versions) r.name = `${root.id || "answers"}-version`;
  const draw = () => {
    const version = (versions.find((r) => r.checked)?.value ?? "second") as Version;
    const step = Number(slider.value);
    svg.innerHTML = drawing(version, step);
    svg.setAttribute("aria-label", label(version, step));
    slider.setAttribute("aria-valuetext", tries(step));
    part(root, "count").textContent = tries(step);
    part(root, "say").innerHTML = say(version, step);
  };
  root.addEventListener("input", draw);
  enable(root);
  return {
    /** "second 300": which version of the server, and how many tries for each name. */
    apply(state) {
      const [version, n] = state.split(" ");
      for (const r of versions) r.checked = r.value === version;
      slider.value = String(Math.max(0, TRIES.indexOf(Number(n))));
      draw();
    },
    target: () => svg,
  };
});
