import { define, enable, part } from "#lib/figure.ts";
import { cross } from "./model.ts";
import { TOTAL, resultHtml, rowsHtml, stripHtml } from "./render.ts";

define("fragment-cut", (root) => {
  const links = [part<HTMLInputElement>(root, "link0"), part<HTMLInputElement>(root, "link1")];
  const rows = part(root, "rows");
  let lost = new Set<number>();

  const draw = () => {
    const mtus = links.map((l) => Number(l.value));
    const [a, b] = cross(TOTAL, mtus);
    mtus.forEach((m, k) => (part(root, `mtu${k}`).textContent = `${m}`));
    part(root, "first").innerHTML = stripHtml(a);
    rows.innerHTML = rowsHtml(b, lost, true);
    part(root, "result").innerHTML = resultHtml(b, lost);
  };

  enable(root);
  draw();
  for (const l of links) l.addEventListener("input", () => {
    lost = new Set();
    draw();
  });
  rows.addEventListener("click", (event) => {
    const row = (event.target as Element).closest<HTMLElement>("[data-start]");
    if (!row) return;
    const start = Number(row.dataset.start);
    if (!lost.delete(start)) lost.add(start);
    draw();
    rows.querySelector<HTMLElement>(`[data-start="${start}"]`)?.focus();
  });
  return {
    /** "1500 1492", with a packet's first payload byte to lose it: "1500 1492 1472". */
    apply(state) {
      const [a, b, gone] = state.split(" ");
      links[0].value = a;
      links[1].value = b;
      lost = new Set(gone ? [Number(gone)] : []);
      draw();
    },
  };
});
