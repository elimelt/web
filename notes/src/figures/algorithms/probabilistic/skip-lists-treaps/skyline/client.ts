import { define, eachFrame, enable, part } from "#lib/figure.ts";
import type { How } from "../model.ts";
import { both, countText, meanHtml, skylineSvg } from "./render.ts";

define("skiptree-skyline", (root) => {
  const count = part<HTMLInputElement>(root, "count");
  const ways = [...root.querySelectorAll<HTMLInputElement>('[name="how"]')];
  const out = root.querySelector("output")!;

  const show = () => {
    const how = ways.find((w) => w.checked)!.value as How;
    const n = Number(count.value);
    const now = both(how, n);
    for (const kind of ["list", "treap"] as const) {
      part(root, kind).innerHTML = skylineSvg(kind, now[kind]);
      part(root, `${kind}-mean`).innerHTML = meanHtml(kind, now[kind], n);
    }
    out.textContent = countText(n);
    count.setAttribute("aria-valuetext", countText(n));
  };
  const later = eachFrame(show);

  enable(root);
  show(); // a reload may have kept the controls where the reader left them
  root.addEventListener("input", later);
  return {
    /** "highest 128" */
    apply(state) {
      const [how, n] = state.split(" ");
      for (const w of ways) w.checked = w.value === how;
      count.value = n;
      show();
    },
  };
});
