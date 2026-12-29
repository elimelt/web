// Browser side: A's late write moves up and down the log by its buttons or by
// dragging its row.

import { define, enable, part } from "#lib/figure.ts";
import { type Check, run } from "./model.ts";
import { START, rowsHtml, verdictHtml } from "./render.ts";

define("late-write", (root) => {
  const log = part(root, "log");
  let state = { ...START };
  let held = false;

  const draw = () => {
    const o = run(state.check, state.place);
    log.innerHTML = rowsHtml(state, o);
    part(root, "verdict").innerHTML = verdictHtml(o);
  };
  const place = (to: number) => {
    const at = Math.max(0, Math.min(2, to));
    if (at === state.place) return;
    state.place = at;
    draw();
  };

  enable(root);
  draw();
  log.addEventListener("click", (event) => {
    const by = Number((event.target as Element).closest<HTMLElement>("[data-by]")?.dataset.by ?? 0);
    if (!by) return;
    place(state.place + by);
    const same = log.querySelector<HTMLButtonElement>(`[data-by="${by}"]`)!;
    (same.disabled ? log.querySelector<HTMLButtonElement>(`[data-by="${-by}"]`)! : same).focus();
  });
  log.addEventListener("pointerdown", (event) => {
    const target = event.target as Element;
    if (event.button || target.closest("button") || !target.closest(".lw-late")) return;
    event.preventDefault();
    held = true;
    log.setPointerCapture(event.pointerId);
    log.classList.add("lw-held");
  });
  log.addEventListener("pointermove", (event) => {
    if (!held) return;
    // Count how many of B's two rows the pointer has passed the middle of.
    const passed = [...log.querySelectorAll(".lw-B")].filter((el) => {
      const r = el.getBoundingClientRect();
      return event.clientY > r.top + r.height / 2;
    }).length;
    place(passed);
  });
  for (const end of ["pointerup", "pointercancel"])
    log.addEventListener(end, () => {
      held = false;
      log.classList.remove("lw-held");
    });
  root.addEventListener("change", (event) => {
    const el = event.target as HTMLInputElement;
    if (el.name !== "check") return;
    state.check = el.value as Check;
    draw();
  });
  return {
    /** "<check> <place>", such as "writes 1". */
    apply(to) {
      const [check, at] = to.split(" ");
      state = { check: check as Check, place: Number(at) };
      root.querySelector<HTMLInputElement>(`[value="${check}"]`)!.checked = true;
      draw();
    },
  };
});
