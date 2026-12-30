// Browser side: the slider moves the second list over the first.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { START, view } from "./render.ts";

define("pb-ml-overlap", (root) => {
  const input = part<HTMLInputElement>(root, "both");
  const text = (name: string, value: string) => {
    part(root, name).textContent = value;
  };
  const draw = () => {
    const v = view(Number(input.value));
    part(root, "lists").dataset.both = input.value;
    part(root, "second").style.left = `${v.shift}%`;
    part(root, "all").setAttribute("d", v.all);
    part(root, "inside").setAttribute("d", v.inside);
    const bar = part(root, "bar");
    bar.style.left = `${v.barLeft}%`;
    bar.style.width = `${v.barWidth}%`;
    bar.toggleAttribute("data-open", v.open);
    const ends = part(root, "ends");
    ends.style.left = `${v.barLeft}%`;
    ends.textContent = `${v.low} to ${v.high}`;
    const peak = part(root, "peak");
    peak.style.left = `${v.peak}%`;
    peak.style.top = `${v.peakTop}%`;
    peak.toggleAttribute("data-edge", v.best === "none");
    peak.toggleAttribute("data-start", v.peak < 5);
    text("peak", v.peakText);
    text("bothText", input.value);
    text("found", v.found);
    text("best", v.best);
    text("unseen", v.unseen);
    input.setAttribute("aria-valuetext", `${input.value} on both lists, best total ${v.best}`);
  };

  enable(root);
  input.addEventListener("input", eachFrame(draw));
  input.value = `${START}`;
  draw();
  return {
    apply(state) {
      input.value = state;
      draw();
    },
  };
});
