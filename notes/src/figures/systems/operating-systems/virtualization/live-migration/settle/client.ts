import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { parse, type Setting } from "./model.ts";
import { drawing, label, show, verdict } from "./render.ts";

const NAMES = ["writes", "link", "limit"] as const;

define("lm-settle", (root) => {
  const input = (k: string) => part<HTMLInputElement>(root, k);
  const svg = part(root, "drawing");
  const read = (): Setting => ({ writes: Number(input("writes").value), link: Number(input("link").value), limit: Number(input("limit").value) });
  const draw = eachFrame(() => {
    const s = read();
    svg.innerHTML = drawing(s);
    svg.setAttribute("aria-label", label(s));
    part(root, "verdict").innerHTML = verdict(s);
    for (const k of NAMES) {
      part(root, `${k}-value`).textContent = show[k](s[k]);
      input(k).setAttribute("aria-valuetext", show[k](s[k]));
    }
  });
  for (const k of NAMES) input(k).addEventListener("input", draw);
  enable(root);
  draw();
  return {
    apply(state) {
      const s = parse(state);
      for (const k of NAMES) input(k).value = String(s[k]);
      draw();
    },
  };
});
