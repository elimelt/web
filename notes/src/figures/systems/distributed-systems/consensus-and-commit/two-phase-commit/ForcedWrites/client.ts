import { define, enable, part } from "../../../../../../lib/figure.ts";
import { settingOf, type Outcome, type Rec } from "./model.ts";
import { costHtml, OPENING, verdict, verdictHtml } from "./render.ts";

define("forced-writes", (root) => {
  const boxes = [...root.querySelectorAll<HTMLButtonElement>("button[data-rec]")];
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="unknown"]')];
  const start = settingOf(OPENING);
  let unknown: Outcome = start.unknown;
  let forced = new Set<Rec>(start.forced);

  const draw = () => {
    const s = { forced, unknown };
    const { lost } = verdict(s);
    for (const b of boxes) {
      b.setAttribute("aria-pressed", String(forced.has(b.dataset.rec as Rec)));
      b.classList.toggle("fw-lost", b.dataset.rec === lost);
    }
    for (const r of radios) r.checked = r.value === unknown;
    for (const id of ["commit", "abort"] as const) part(root, `cost-${id}`).textContent = costHtml(s, id);
    part(root, "verdict").innerHTML = verdictHtml(s);
  };
  for (const b of boxes) {
    b.addEventListener("click", () => {
      const r = b.dataset.rec as Rec;
      if (!forced.delete(r)) forced.add(r);
      draw();
    });
  }
  for (const r of radios) {
    r.addEventListener("change", () => {
      unknown = r.value as Outcome;
      draw();
    });
  }
  enable(root);
  return {
    apply: (state) => {
      const s = settingOf(state);
      unknown = s.unknown;
      forced = new Set(s.forced);
      draw();
    },
  };
});
