import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { KINDS, type Kind } from "./model.ts";
import { OPENING, view, type State } from "./render.ts";

define("bus-counts", (root) => {
  const state: State = { count: [...OPENING.count], cores: OPENING.cores };
  const boxes = Object.fromEntries(KINDS.map((k) => [k, part<HTMLInputElement>(root, `count-${k}`)])) as Record<Kind, HTMLInputElement>;
  const cores = [...root.querySelectorAll<HTMLButtonElement>('button[name="cores"]')];
  const rows = [...root.querySelectorAll<HTMLElement>("[data-row]")];

  const draw = eachFrame(() => {
    const v = view(state);
    rows.forEach((row, i) => {
      const r = v.rows[i];
      row.classList.toggle("bw-same", r.level);
      for (const k of KINDS) row.querySelector<HTMLElement>(`b.bw-${k}`)!.style.width = r.widths[k];
      Object.assign(row.querySelector<HTMLElement>(".bw-spread")!.style, { left: r.from, width: r.to });
      row.querySelector("output")!.textContent = r.rate;
      row.querySelector("small")!.textContent = r.all;
    });
    Object.assign(part(root, "band").style, { left: v.bandFrom, width: v.bandTo });
    part(root, "said").textContent = v.said;
    for (const t of root.querySelectorAll<HTMLElement>(".bw-tiles i")) t.toggleAttribute("data-off", !state.count.includes(t.dataset.kind as Kind));
    for (const b of cores) b.setAttribute("aria-pressed", String(Number(b.value) === state.cores));
  });

  for (const k of KINDS)
    boxes[k].addEventListener("change", () => {
      state.count = KINDS.filter((kind) => boxes[kind].checked);
      draw();
    });
  for (const b of cores)
    b.addEventListener("click", () => {
      state.cores = Number(b.value);
      draw();
    });
  enable(root);
  root.querySelector("fieldset")!.disabled = false;

  return {
    // "rfw 1": the kinds of line to count, then the cores.
    apply(to) {
      const [count, n] = to.split(" ");
      state.count = KINDS.filter((k) => count.includes(k));
      state.cores = Number(n);
      for (const k of KINDS) boxes[k].checked = state.count.includes(k);
      draw();
    },
  };
});
