// Browser side: machines switch off and on, a small map sets all three of its
// machines at once, and the rule for placing copies redraws both.

import { define, enable, part } from "#lib/figure.ts";
import { MACHINES, TRIPLES, holds, type Placement } from "./model.ts";
import { START, mapLabel, readout, score, status } from "./render.ts";

const COLUMNS = 12;

define("copy-triples", (root) => {
  const rack = [...root.querySelectorAll<SVGGElement>("[data-machine]")];
  const maps = [...root.querySelectorAll<SVGGElement>("[data-triple]")];
  const rules = [...root.querySelectorAll<HTMLInputElement>('[name="placement"]')];
  let { placement, off } = START;

  const draw = () => {
    for (const r of rules) r.checked = r.value === placement;
    rack.forEach((b, m) => {
      b.setAttribute("aria-pressed", `${off.includes(m)}`);
      b.querySelector(".ct-status")!.textContent = status(placement, off, m);
    });
    maps.forEach((b, i) => {
      b.classList.toggle("ct-fatal", holds(placement, i));
      b.classList.toggle("ct-now", TRIPLES[i].every((m) => off.includes(m)));
      b.setAttribute("aria-label", mapLabel(placement, i));
    });
    part(root, "read").innerHTML = readout(placement, off);
    part(root, "score").innerHTML = score(placement);
  };
  /** One map is on the tab path; the arrow keys go to the others. */
  const stop = (i: number) => maps.forEach((b, j) => b.setAttribute("tabindex", i === j ? "0" : "-1"));
  const focus = (i: number) => {
    stop(i);
    maps[i].focus();
  };
  const press = (b: SVGGElement) => {
    if (b.dataset.triple) {
      const i = Number(b.dataset.triple);
      off = TRIPLES[i];
      stop(i);
    } else {
      const m = Number(b.dataset.machine);
      off = off.includes(m) ? off.filter((x) => x !== m) : [...off, m].sort((a, c) => a - c);
    }
    draw();
  };
  const button = (event: Event) => (event.target as Element).closest<SVGGElement>("[data-machine], [data-triple]");

  enable(root);
  for (const b of rack) b.setAttribute("tabindex", "0");
  stop(0);
  root.addEventListener("change", (event) => {
    const r = event.target as HTMLInputElement;
    if (r.name !== "placement") return;
    placement = r.value as Placement;
    draw();
  });
  root.addEventListener("click", (event) => {
    const b = button(event);
    if (b) press(b);
  });
  root.addEventListener("keydown", (event) => {
    const b = button(event);
    if (!b) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      press(b);
      return;
    }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS, ArrowDown: COLUMNS }[event.key];
    const to = b.dataset.triple && step ? Number(b.dataset.triple) + step : -1;
    if (!step || !b.dataset.triple) return;
    event.preventDefault();
    if (maps[to]) focus(to);
  });
  return {
    /** "row ABF": a rule, and the machines that are off ("row -" for none). */
    apply(state) {
      const [rule, letters = ""] = state.split(" ");
      placement = rule as Placement;
      off = [...letters].map((c) => MACHINES.indexOf(c)).filter((m) => m >= 0);
      draw();
    },
    /** Where the whole doesn't fit: the machines when one is off, the maps when three are. */
    target: () => (root.offsetHeight < innerHeight ? root : part(root, off.length === 3 ? "maps" : "rack").parentElement),
  };
});
