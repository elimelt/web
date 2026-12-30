// Browser side: press a part to move it into or out of the kernel.

import { define, enable, part } from "#lib/figure.ts";
import { MOVABLE, REGIONS, START, parse, reach, type Movable, type Part, type State } from "./model.ts";
import { move, readout, roadHtml, status } from "./render.ts";

define("wall-map", (root) => {
  let state: State = START;
  const iommu = part<HTMLInputElement>(root, "iommu");
  const bugs = [...root.querySelectorAll<HTMLInputElement>('input[name="bug"]')];
  // Radio groups are per document, so two maps on a page need two names.
  for (const b of bugs) b.name = `bug-${root.id || "map"}`;

  const draw = () => {
    const hits = reach(state);
    for (const r of REGIONS) {
      const box = part(root, `box-${r}`);
      box.classList.toggle("wm-hit-pointer", hits[r] === "pointer");
      box.classList.toggle("wm-hit-disk", hits[r] === "disk");
      part(root, `status-${r}`).textContent = status(hits[r]);
      if (r !== "core") part(root, `bug-${r}`).hidden = r !== state.bug;
    }
    for (const p of MOVABLE) {
      const out = state.out.includes(p);
      part(root, `box-${p}`).dataset.out = String(out);
      part(root, `move-${p}`).textContent = move(out);
    }
    for (const b of bugs) b.checked = b.value === state.bug;
    iommu.checked = state.iommu;
    part(root, "road").innerHTML = roadHtml(state);
    part(root, "readout").textContent = readout(state);
  };
  const set = (next: Partial<State>) => {
    state = { ...state, ...next };
    draw();
  };

  for (const p of MOVABLE) {
    part(root, `box-${p}`).addEventListener("click", () =>
      set({ out: MOVABLE.filter((q: Movable) => (q === p) !== state.out.includes(q)) }),
    );
  }
  for (const b of bugs) b.addEventListener("change", () => set({ bug: b.value as Part }));
  iommu.addEventListener("change", () => set({ iommu: iommu.checked }));
  enable(root);
  return { apply: (text) => set(parse(text)) };
});
