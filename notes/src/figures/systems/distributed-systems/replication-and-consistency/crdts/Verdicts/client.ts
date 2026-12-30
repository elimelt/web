import { define, enable, part } from "../../../../../../lib/figure.ts";
import { SCENES, START, type Act, type Phone, type State } from "./model.ts";
import { cellHtml, cellLabel, joinHtml, verdictsHtml } from "./render.ts";

const NEXT = new Map<Act, Act>([[null, "add"], ["add", "remove"], ["remove", null]]);
const fresh = <T>(x: T): T => JSON.parse(JSON.stringify(x));

define("tent-rules", (root) => {
  let s: State = fresh(START);
  const slow = part<HTMLInputElement>(root, "slow");
  const draw = () => {
    for (const b of root.querySelectorAll<HTMLElement>(".tr-cell")) {
      const p = b.dataset.phone as Phone;
      const h = Number(b.dataset.hour);
      b.innerHTML = cellHtml(s, p, h);
      b.setAttribute("aria-label", cellLabel(s, p, h));
    }
    for (const b of root.querySelectorAll<HTMLElement>(".tr-join")) {
      const on = s.heard[Number(b.dataset.join)];
      b.innerHTML = joinHtml(on);
      b.setAttribute("aria-pressed", String(on));
      b.classList.toggle("tr-cut", !on);
    }
    slow.checked = s.slow;
    part(root, "verdicts").innerHTML = verdictsHtml(s);
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("button");
    if (!b) return;
    if (b.dataset.join) s.heard[Number(b.dataset.join)] = !s.heard[Number(b.dataset.join)];
    else {
      const acts = s.acts[b.dataset.phone as Phone];
      const h = Number(b.dataset.hour);
      acts[h] = NEXT.get(acts[h])!;
    }
    draw();
  });
  slow.addEventListener("change", () => {
    s.slow = slow.checked;
    draw();
  });
  enable(root);
  draw();
  return {
    apply(state) {
      s = fresh(SCENES[state]);
      draw();
    },
  };
});
