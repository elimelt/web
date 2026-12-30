import { define, enable, part } from "#lib/figure.ts";
import { KINDS, LEVELS, ORDERS, type Kind } from "./model.ts";
import { OPENING, detailHtml, gridHtml, whatHtml, type State } from "./render.ts";

define("tx-orders", (root) => {
  const state: State = { ...OPENING };
  const lock = part<HTMLInputElement>(root, "lock");
  const grid = part(root, "grid");

  const draw = (focus = false) => {
    for (const b of root.querySelectorAll<HTMLElement>(".or-kind")) b.setAttribute("aria-pressed", `${b.dataset.kind === state.kind}`);
    lock.checked = state.lock;
    part(root, "what").innerHTML = whatHtml(state.kind);
    grid.innerHTML = gridHtml(state);
    part(root, "detail").innerHTML = detailHtml(state);
    enable(grid);
    if (focus) grid.querySelector<HTMLElement>('[tabindex="0"]')!.focus();
  };

  enable(root);
  part(root, "kinds").addEventListener("click", (event) => {
    const kind = (event.target as Element).closest<HTMLElement>("[data-kind]")?.dataset.kind as Kind | undefined;
    if (!kind) return;
    state.kind = kind;
    draw();
  });
  lock.addEventListener("change", () => {
    state.lock = lock.checked;
    draw();
  });
  grid.addEventListener("click", (event) => {
    const cell = (event.target as Element).closest<HTMLElement>("[data-l]");
    if (!cell) return;
    state.level = Number(cell.dataset.l);
    state.order = Number(cell.dataset.o);
    draw(true);
  });
  grid.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
    if (!by) return;
    event.preventDefault();
    state.level = Math.max(0, Math.min(LEVELS.length - 1, state.level + by[0]));
    state.order = Math.max(0, Math.min(ORDERS.length - 1, state.order + by[1]));
    draw(true);
  });
  return {
    /** "kind[+lock] level-index order", as in "counter 1 AABABB". */
    apply(to) {
      const [program, level, order] = to.split(" ");
      const [kind, how] = program.split("+");
      if (!KINDS.includes(kind as Kind)) return;
      Object.assign(state, { kind, lock: how === "lock", level: Number(level), order: ORDERS.indexOf(order) });
      draw();
    },
  };
});
