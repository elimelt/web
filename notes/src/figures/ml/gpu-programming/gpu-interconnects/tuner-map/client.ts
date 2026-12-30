// Browser side: choose a cell by click or arrow keys; the switch redraws the map.

import { define, enable, part } from "#lib/figure.ts";
import { GPUS, SIZES } from "./model.ts";
import { START, type State, detail, look } from "./render.ts";

define("nccl-tuner-map", (root) => {
  const st: State = { ...START };
  const cells = [...root.querySelectorAll<HTMLButtonElement>(".tm-cell")];
  const box = part<HTMLInputElement>(root, "switch");
  const rows = [...GPUS].reverse();

  const draw = () => {
    look(st).forEach((x, i) => {
      const b = cells[i];
      b.textContent = x.letter;
      b.style.setProperty("--way", `var(--c-${x.c})`);
      b.setAttribute("aria-label", x.label);
      b.setAttribute("aria-pressed", String(x.on));
      b.tabIndex = x.on ? 0 : -1;
    });
    part(root, "or").innerHTML = st.useSwitch ? ", <b>T</b>ree or <b>S</b>witch" : " or <b>T</b>ree";
    part(root, "detail").innerHTML = detail(st);
  };
  const go = (r: number, c: number) => {
    if (r < 0 || c < 0 || r >= rows.length || c >= SIZES.length) return;
    st.gpus = rows[r];
    st.size = SIZES[c];
    draw();
    cells[r * SIZES.length + c].focus();
  };

  enable(root);
  box.checked = false;
  box.addEventListener("change", () => {
    st.useSwitch = box.checked;
    draw();
  });
  cells.forEach((b, i) => {
    const r = Math.floor(i / SIZES.length);
    const c = i % SIZES.length;
    b.addEventListener("click", () => go(r, c));
    b.addEventListener("keydown", (event) => {
      const by = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key];
      if (!by) return;
      event.preventDefault();
      go(r + by[0], c + by[1]);
    });
  });
  return {
    /** "gpus size" with an optional "switch", the size in bytes. */
    apply(state) {
      const [gpus, size, sw] = state.split(" ");
      st.gpus = Number(gpus);
      st.size = Number(size);
      st.useSwitch = box.checked = sw === "switch";
      draw();
    },
  };
});
