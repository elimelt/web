// Browser side: the draft's bars are dragged, or moved with the arrow keys,
// and 20,000 words are drawn again at every change.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { DRAFTS, START, bend, type Rule } from "./model.ts";
import { rows, said } from "./render.ts";

define("spec-bend", (root) => {
  let draft = START.draft;
  let rule: Rule = START.rule;
  const lines = [...root.querySelectorAll<HTMLElement>("[data-row]")];
  const sliders = lines.map((l) => l.querySelector<HTMLElement>("[role=slider]")!);
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];

  const draw = () => {
    const r = rows(draft, rule);
    lines.forEach((line, i) => {
      const x = r.rows[i];
      const set = (sel: string, width: string) => (line.querySelector<HTMLElement>(sel)!.style.width = width);
      set(".sb-draft .sb-kept", x.under);
      set(".sb-over", x.over);
      set(".sb-out .sb-kept", x.kept);
      set(".sb-filled", x.filled);
      const share = line.querySelector<HTMLElement>(".sb-share")!;
      share.textContent = x.share;
      share.classList.toggle("sb-off", x.off);
      sliders[i].setAttribute("aria-valuenow", String(Math.round(draft[i] * 100)));
      sliders[i].setAttribute("aria-valuetext", said(draft, i));
    });
    part(root, "score").innerHTML = r.score;
    for (const b of radios) b.checked = b.value === rule;
  };
  const soon = eachFrame(draw);

  sliders.forEach((el, i) => {
    el.tabIndex = 0;
    const to = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      draft = bend(draft, i, (event.clientX - box.left) / box.width);
      soon();
    };
    el.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      el.setPointerCapture(event.pointerId);
      to(event);
    });
    el.addEventListener("pointermove", (event) => {
      if (el.hasPointerCapture(event.pointerId)) to(event);
    });
    el.addEventListener("keydown", (event) => {
      const by = { ArrowLeft: -0.01, ArrowDown: -0.01, ArrowRight: 0.01, ArrowUp: 0.01, PageDown: -0.1, PageUp: 0.1, Home: -1, End: 1 }[event.key];
      if (!by) return;
      event.preventDefault();
      draft = bend(draft, i, Math.round((draft[i] + by) * 100) / 100);
      soon();
    });
  });
  for (const b of radios) {
    // Two copies of the figure on a page must not share one choice.
    b.name = `${root.id}-rule`;
    b.addEventListener("change", () => {
      rule = b.value as Rule;
      draw();
    });
  }
  enable(root);
  root.classList.add("sb-live");
  return {
    /** "left", or a rule and a draft: "again close". */
    apply(state) {
      const [r, d] = state.split(" ");
      rule = r as Rule;
      if (d) draft = DRAFTS[d];
      draw();
    },
  };
});
