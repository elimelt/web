import { define, part } from "#lib/figure.ts";
import { SIZE, type Mark } from "./model.ts";
import { FIRST, cells, readout, totals } from "./render.ts";

const STEP: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

define("mark-grid", (root) => {
  const grid = part(root, "grid");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="mg-mark"]')];
  let { mark, cell } = FIRST;

  const draw = (focus = false) => {
    grid.innerHTML = cells(mark, cell);
    part(root, "read").innerHTML = readout(mark, cell);
    part(root, "total").textContent = totals(mark);
    if (focus) grid.querySelector<HTMLElement>(`[data-v="${cell}"]`)!.focus();
  };
  const set = (m: Mark) => {
    mark = m;
    for (const r of radios) r.checked = r.value === m;
    draw();
  };

  for (const r of radios) r.addEventListener("change", () => set(r.value as Mark));
  // A reload keeps the browser's own choice of radio.
  const kept = radios.find((r) => r.checked);
  if (kept && kept.value !== mark) set(kept.value as Mark);

  grid.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-v]");
    if (!b) return;
    cell = Number(b.dataset.v);
    draw(true);
  });
  grid.addEventListener("keydown", (event) => {
    const step = STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const row = Math.floor(cell / SIZE) + step[0], col = (cell % SIZE) + step[1];
    if (row < 0 || col < 0 || row >= SIZE || col >= SIZE) return;
    cell = row * SIZE + col;
    draw(true);
  });
  return { apply: (state) => set(state as Mark) };
});
